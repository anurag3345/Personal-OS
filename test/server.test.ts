import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

// Also run against a real Postgres, as on Neon: TEST_DATABASE_URL=… npm test. Use an empty database.
const remote = process.env.TEST_DATABASE_URL;
const origin = 'http://localhost:5200';
const owner = { email: 'owner@example.com', name: 'Owner', password: 'correct horse battery' };
let dir: string;
let server: { auth: typeof import('@server/auth'); api: typeof import('@server/api') };

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pos-'));
  process.env.DATA_DIR = dir;
  if (remote) Object.assign(process.env, { DATABASE_URL: remote, BETTER_AUTH_SECRET: 'only-for-tests-only-for-tests-only-for-tests' });
  server = { auth: await import('@server/auth'), api: await import('@server/api') };
}, 60_000);
afterAll(() => rm(dir, { recursive: true, force: true }));

// Online, one address gets only a few login attempts at a time. Each request comes from its own, unless a test says otherwise.
let visitors = 0;
const request = (path: string, init: RequestInit = {}) =>
  new Request(origin + path, { ...init, headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${++visitors}`, ...init.headers } });
const signIn = async (password: string, headers?: HeadersInit) =>
  (await server.auth.auth()).handler(request('/api/auth/sign-in/email', { method: 'POST', headers, body: JSON.stringify({ email: owner.email, password }) }));

const signUp = async (account: object) => (await server.auth.auth()).handler(request('/api/auth/sign-up/email', { method: 'POST', body: JSON.stringify(account) }));

it('makes accounts, and lets only the right password in', async () => {
  expect(await server.auth.hasAccounts()).toBe(false);
  expect((await signUp({ ...owner, password: 'too short' })).ok).toBe(false);
  expect((await signUp(owner)).status).toBe(200);
  expect(await server.auth.hasAccounts()).toBe(true);
  expect((await signUp({ ...owner, password: 'another long password' })).ok).toBe(false);
  // Online, only the first person can make an account.
  expect((await signUp({ ...owner, email: 'second@example.com' })).status).toBe(remote ? 403 : 200);
  expect((await signIn('not the password')).status).toBe(401);
}, 60_000);

it.runIf(remote)('slows down someone who keeps guessing the password', async () => {
  const guess = async () => (await signIn('not the password', { 'x-forwarded-for': '198.51.100.7' })).status;
  expect([await guess(), await guess(), await guess(), await guess()]).toEqual([401, 401, 401, 429]);
}, 60_000);

it.skipIf(remote)('offers sign-up only at a localhost address while the database is on this computer', async () => {
  expect(await server.auth.canSignUp(request('/'))).toBe(true);
  expect(await server.auth.canSignUp(request('/', { headers: { host: 'example.com' } }))).toBe(false);
});

it('runs requests as the signed-in owner, under row level security', async () => {
  const response = await signIn(owner.password);
  const cookie = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const { id } = (await response.json()).user;
  const who = "select current_user as role, auth.user_id() as id, has_schema_privilege('login', 'usage') as login";
  expect(await server.api.asOwner(request('/', { headers: { cookie } }), who)).toEqual([{ role: 'authenticated', id, login: false }]);
  await expect(server.api.asOwner(request('/'), who)).rejects.toThrow(/Sign in/);
});

it('refuses changes sent from another website', async () => {
  const answer = server.api.route(async () => 'done');
  expect((await answer(request('/', { method: 'POST' }))).status).toBe(200);
  expect((await answer(request('/', { method: 'POST', headers: { origin: 'https://example.com' } }))).status).toBe(403);
});
