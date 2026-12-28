import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// npm runs everything from the project folder. The server uses this file too, after bundling, so it
// cannot look for files next to itself.
const root = process.cwd();
const migrationsDir = join(root, 'database', 'migrations');

/** Loads the .env file at the project root, if there is one. Real environment variables win. */
export function loadEnv() {
  if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
}

export function requireEnv(...names) {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) {
    fail(`Missing ${missing.join(', ')}. Add ${missing.length > 1 ? 'them' : 'it'} to the .env file at the project root.`);
  }
  return names.map((name) => process.env[name]);
}

export function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

export async function readMigrations() {
  const names = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
  return Promise.all(
    names.map(async (name) => {
      const sql = await readFile(join(migrationsDir, name), 'utf8');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    }),
  );
}

/**
 * Applies pending migrations, each in its own transaction.
 * `db` needs query(sql, params) for one statement and exec(sql) for a script.
 */
export async function migrate(db, log = () => {}) {
  await db.exec(`
    create schema if not exists app_private;
    create table if not exists app_private.schema_migrations (
      name text primary key, checksum text not null, applied_at timestamptz not null default now());`);
  const { rows } = await db.query('select name, checksum from app_private.schema_migrations');
  const applied = new Map(rows.map((row) => [row.name, row.checksum]));
  let count = 0;
  for (const migration of await readMigrations()) {
    const known = applied.get(migration.name);
    if (known === migration.checksum) continue;
    if (known) throw new Error(`${migration.name} was edited after it was applied. Add a new migration instead.`);
    await db.exec('begin');
    try {
      await db.exec(migration.sql);
      await db.query('insert into app_private.schema_migrations (name, checksum) values ($1, $2)', [
        migration.name,
        migration.checksum,
      ]);
      await db.exec('commit');
    } catch (error) {
      await db.exec('rollback');
      throw new Error(`${migration.name}: ${error.message}`, { cause: error });
    }
    log(`Applied ${migration.name}`);
    count++;
  }
  return count;
}
