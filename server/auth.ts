import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { Kysely, WithSchemaPlugin } from 'kysely';
import { database, dataDir, isLocal } from './db';

export const appUrl = process.env.APP_URL ?? 'http://localhost:5200';

/** Anyone at this computer can make an account. Online, sign-up stays closed until ALLOW_SIGN_UP is "true". */
export const signUpOpen = process.env.ALLOW_SIGN_UP ? process.env.ALLOW_SIGN_UP === 'true' : isLocal;

/** The local database takes new accounts only through a localhost address. */
export const canSignUp = (request: Request) =>
  signUpOpen && (!isLocal || /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get('host') ?? new URL(request.url).host));

async function options() {
  const { dialect } = await database();
  return {
    baseURL: appUrl,
    secret: process.env.BETTER_AUTH_SECRET ?? (await localSecret()),
    database: { db: new Kysely<any>({ dialect, plugins: [new WithSchemaPlugin('login')] }), type: 'postgres' },
    emailAndPassword: { enabled: true, disableSignUp: !signUpOpen, minPasswordLength: 12, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
    // Slows down password guessing. On this computer nobody else can reach the login.
    rateLimit: { enabled: !isLocal, storage: 'database' },
    // Cookies are shared by every port on localhost, so the test copy needs its own name.
    advanced: { cookiePrefix: process.env.DEMO ? 'personal-os-demo' : 'personal-os', database: { generateId: 'uuid' } },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions;
}

const create = async () => betterAuth(await options());
let instance: ReturnType<typeof create> | undefined;

export function auth() {
  instance ??= create().catch((error) => {
    instance = undefined;
    throw error;
  });
  return instance;
}

export async function hasAccounts(): Promise<boolean> {
  const { adapter } = await (await auth()).$context;
  return (await adapter.count({ model: 'user' })) > 0;
}

/** Signs the login cookies. On this computer it is made once and kept next to the data. */
async function localSecret(): Promise<string> {
  if (!isLocal) throw new Error('BETTER_AUTH_SECRET is not set. See docs/hosting.md.');
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  const file = join(dataDir(), 'secret');
  await writeFile(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  return readFile(file, 'utf8');
}
