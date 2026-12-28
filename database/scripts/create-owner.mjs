// Creates your account in the database that DATABASE_URL names: npm run owner:create
// Only needed online. On your own computer the app asks the first time you open it.
import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import pg from 'pg';
import { askOwner } from './ask-owner.mjs';
import { fail, loadEnv, requireEnv } from './lib.mjs';

loadEnv();
const [connectionString] = requireEnv('DATABASE_URL');
const client = new pg.Client({ connectionString });
await client.connect();
try {
  const { rows: [known] } = await client.query(`select to_regclass('login."user"') is not null as ready`);
  if (!known.ready) throw new Error('Run "npm run db:migrate" first.');
  const { rows } = await client.query('select 1 from login."user" limit 1');
  if (rows.length) throw new Error('This database already has an account.');
  const { email, name, password } = await askOwner();
  const id = randomUUID();
  await client.query('begin');
  await client.query('insert into login."user" ("id", "name", "email", "emailVerified") values ($1, $2, $3, false)', [id, name, email.toLowerCase()]);
  await client.query(
    `insert into login."account" ("accountId", "providerId", "userId", "password", "updatedAt") values ($1, 'credential', $2, $3, now())`,
    [id, id, await hashPassword(password)],
  );
  await client.query('commit');
  console.log('\nAccount created. You can sign in now.');
} catch (error) {
  fail(error.message);
} finally {
  await client.end();
}
