// Puts a backup from R2 into a database.
//   npm run restore -- --list
//   npm run restore -- --to <connection string> [--backup <name>] [--replace]
//
// --replace allows restoring over a database that already has Personal OS data in it
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { Decrypter } from 'age-encryption';
import pg from 'pg';
import { fail, loadEnv, readMigrations, requireEnv } from './lib.mjs';
import { connectionEnv, run } from './pg-tools.mjs';
import { openBucket } from './r2.mjs';

const { values: options } = parseArgs({
  options: {
    list: { type: 'boolean' },
    to: { type: 'string' },
    backup: { type: 'string' },
    replace: { type: 'boolean' },
  },
});

loadEnv();
const bucket = openBucket();
const backups = await bucket.list('daily/').catch((error) => fail(error.message));
if (options.list) {
  console.log(backups.join('\n') || 'No backups yet.');
  process.exit();
}
if (!options.to) fail('Say which database to restore into: npm run restore -- --to <connection string>');
const [passphrase] = requireEnv('BACKUP_PASSPHRASE');
const key = options.backup ?? backups.at(-1);
if (!key) fail('There are no backups yet.');

const client = new pg.Client({ connectionString: options.to });
await client.connect();
try {
  const { rows: [target] } = await client.query("select to_regclass('public.sync_state') is not null as used");
  if (target.used && !options.replace) {
    fail('That database already has Personal OS data. To replace all of it with the backup, add --replace.');
  }

  console.log(`Restoring ${key}`);
  const decrypter = new Decrypter();
  decrypter.addPassphrase(passphrase);
  const dump = await decrypter.decrypt(await bucket.get(key)).catch(() => fail('Could not open the backup. Is BACKUP_PASSPHRASE the one it was made with?'));

  // Roles belong to the whole server, so a backup does not include them.
  await client.query((await readMigrations())[0].sql);

  // The public schema and its default privileges belong to the database, so leave them in place
  // and restore only what is inside. Every table carries its own grants.
  const env = connectionEnv(options.to);
  const contents = (await run('pg_restore', ['--list'], { input: dump })).toString();
  const wanted = contents.split('\n').filter((line) => !/ (SCHEMA|COMMENT|ACL) - (SCHEMA )?public | DEFAULT ACL /.test(line)).join('\n');
  const folder = await mkdtemp(`${tmpdir()}/personal-os-`);
  try {
    await writeFile(`${folder}/list`, wanted);
    await run(
      'pg_restore',
      ['--single-transaction', '--exit-on-error', '--no-owner', '--clean', '--if-exists', `--use-list=${folder}/list`, '--dbname', env.PGDATABASE],
      { env, input: dump },
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }

  await client.query('begin');
  await client.query('grant usage on schema public to authenticated');
  // Tells every device to compare its data with the restored copy.
  await client.query('update public.sync_epoch set epoch = gen_random_uuid()');
  await client.query('commit');
  console.log('Restored. Sign in with the account and password from the backup.');
} catch (error) {
  fail(`Restore failed. ${error.message}`);
} finally {
  await client.end();
}
