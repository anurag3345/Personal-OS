// Saves an encrypted copy of the database to R2: npm run backup
// The file is in the standard "age" format, so the age command line tool can also open it.
import { Encrypter } from 'age-encryption';
import { fail, loadEnv, requireEnv } from './lib.mjs';
import { connectionEnv, run } from './pg-tools.mjs';
import { openBucket } from './r2.mjs';

loadEnv();
const [databaseUrl, passphrase] = requireEnv('DATABASE_URL', 'BACKUP_PASSPHRASE');
if (passphrase.length < 16) fail('BACKUP_PASSPHRASE is too short. Use at least 16 characters.');

try {
  const bucket = openBucket();
  const dump = await run(
    'pg_dump',
    ['--format=custom', '--no-owner', '--schema=public', '--schema=app_private', '--schema=login', '--schema=auth'],
    { env: connectionEnv(databaseUrl) },
  );
  const encrypter = new Encrypter();
  encrypter.setPassphrase(passphrase);
  const file = await encrypter.encrypt(dump);

  const key = `daily/${new Date().toISOString().replace(/[:.]/g, '-')}.dump.age`;
  await bucket.put(key, file);
  const stored = await bucket.size(key);
  if (stored !== file.length) throw new Error(`R2 stored ${stored} bytes instead of ${file.length}`);
  console.log(`Saved ${key} (${Math.ceil(stored / 1024)} KB)`);
} catch (error) {
  fail(`Backup failed. ${error.message}`);
}
