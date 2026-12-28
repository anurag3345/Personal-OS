// Run after rewinding the database in the Neon console: npm run db:new-epoch
// Every device then compares all of its data with the server and sends back what is missing.
import pg from 'pg';
import { loadEnv, requireEnv } from './lib.mjs';

loadEnv();
const [connectionString] = requireEnv('DATABASE_URL');
const client = new pg.Client({ connectionString });
await client.connect();
await client.query('update public.sync_epoch set epoch = gen_random_uuid()');
await client.end();
console.log('Done. Each device will do a full comparison the next time it syncs.');
