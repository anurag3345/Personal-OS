import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGliteDialect, PostgresDialect, type Dialect } from 'kysely';
import pg from 'pg';
import { migrate } from '../database/scripts/lib.mjs';

type Rows = Record<string, any>[];
type Run = (sql: string, params?: unknown[]) => Promise<Rows>;

export interface Database {
  /** True when the data is in the .data folder on this computer, not in Neon. */
  local: boolean;
  dialect: Dialect;
  transaction<T>(work: (run: Run) => Promise<T>): Promise<T>;
}

/** Where a database on this computer keeps its files. */
export const dataDir = () => process.env.DATA_DIR ?? join(process.cwd(), '.data');

export const isLocal = !process.env.DATABASE_URL;

// Next.js can load this file more than once. Two copies must never open the same folder.
const shared = globalThis as { personalOsDatabase?: Promise<Database> };

export function database(): Promise<Database> {
  shared.personalOsDatabase ??= (isLocal ? openLocal() : openRemote(process.env.DATABASE_URL!)).catch((error) => {
    shared.personalOsDatabase = undefined;
    throw error;
  });
  return shared.personalOsDatabase;
}

/** Postgres that runs inside this process. Its tables are created and updated by themselves. */
async function openLocal(): Promise<Database> {
  if (process.env.VERCEL) throw new Error('DATABASE_URL is not set. See docs/hosting.md.');
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  const db = await PGlite.create(join(dataDir(), 'database'));
  await migrate({ query: (sql: string, params?: unknown[]) => db.query(sql, params), exec: (sql: string) => db.exec(sql) });
  return {
    local: true,
    dialect: new PGliteDialect({ pglite: db }),
    transaction: (work) => db.transaction((tx) => work(async (sql, params) => (await tx.query<Record<string, any>>(sql, params)).rows)),
  };
}

/** Neon, or any Postgres. "npm run db:migrate" creates and updates its tables. */
async function openRemote(connectionString: string): Promise<Database> {
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
  // Neon closes idle connections when it sleeps. The pool replaces them.
  pool.on('error', (error) => console.warn(`Database connection closed: ${error.message}`));
  return {
    local: false,
    dialect: new PostgresDialect({ pool }),
    async transaction(work) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query('begin');
        const result = await work(async (sql, params) => (await client.query(sql, params)).rows);
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch((failure) => { broken = failure; });
        throw error;
      } finally {
        client.release(broken);
      }
    },
  };
}
