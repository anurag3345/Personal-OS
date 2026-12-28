// Applies database migrations: npm run db:migrate
import pg from 'pg';
import { fail, loadEnv, migrate, requireEnv } from './lib.mjs';

loadEnv();
const [connectionString] = requireEnv('DATABASE_URL');
const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query("select pg_advisory_lock(hashtext('personal-os-migrate'))");
  const count = await migrate(
    { query: (sql, params) => client.query(sql, params), exec: (sql) => client.query(sql) },
    console.log,
  );
  console.log(count ? 'Done.' : 'The database is already up to date.');
} catch (error) {
  fail(error.message);
} finally {
  await client.end();
}
