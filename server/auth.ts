import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError } from 'better-auth/api';
import { Kysely, WithSchemaPlugin } from 'kysely';
import { database, dataDir, isLocal } from './db';

// Vercel tells the app its own address. Set APP_URL when the app is somewhere else.
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const appUrl = process.env.APP_URL || (vercelUrl ? `https://${vercelUrl}` : 'http://localhost:5200');

/** Who can make an account. On this computer anyone can. Online only the first person can, and then it closes. ALLOW_SIGN_UP "true" or "false" overrules both. */
const signUp = process.env.ALLOW_SIGN_UP ? (process.env.ALLOW_SIGN_UP === 'true' ? 'anyone' : 'nobody') : isLocal ? 'anyone' : 'first';

export async function canSignUp(request: Request): Promise<boolean> {
  // The local database takes new accounts only through a localhost address.
  if (isLocal && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.get('host') ?? new URL(request.url).host)) return false;
  return signUp === 'anyone' || (signUp === 'first' && !(await hasAccounts()));
}

async function options() {
  const { dialect } = await database();
  return {
    baseURL: appUrl,
    secret: process.env.BETTER_AUTH_SECRET ?? (await localSecret()),
    database: { db: new Kysely<any>({ dialect, plugins: [new WithSchemaPlugin('login')] }), type: 'postgres' },
    emailAndPassword: { enabled: true, disableSignUp: signUp === 'nobody', minPasswordLength: 12, maxPasswordLength: 128 },
    databaseHooks: {
      user: {
        create: {
          before: async () => {
            if (signUp === 'first' && (await hasAccounts())) throw new APIError('FORBIDDEN', { message: 'New accounts are closed here' });
          },
        },
      },
    },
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
