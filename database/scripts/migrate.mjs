// Applies database migrations: npm run db:migrate
// Vercel runs this before each build. See vercel.json.
import pg from 'pg';
import { fail, loadEnv, migrate, requireEnv } from './lib.mjs';

loadEnv();
if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log('Only production updates the database.');
  process.exit(0);
}
// A pooled connection can lose the lock below, so use the direct one where there is one.
const connectionString = process.env.DATABASE_URL_UNPOOLED || requireEnv('DATABASE_URL')[0];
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
