import { z } from 'zod';
import { appUrl, auth } from './auth';
import { database } from './db';

export class Refused extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const MAX_BODY = 4 * 1024 * 1024;

/** Turns a function into an API route: JSON out, and errors the app understands. */
export function route(work: (request: Request) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    try {
      // Browsers always send Origin with these, so another website cannot use your login.
      if (request.method !== 'GET' && request.headers.get('origin') !== new URL(appUrl).origin) throw new Refused(403, 'This request came from another website');
      return Response.json(await work(request), { headers: { 'cache-control': 'no-store' } });
    } catch (error) {
      if (error instanceof Refused) return problem(error.status, error.message);
      if (error instanceof z.ZodError) return problem(400, 'The request is not complete');
      const { code, message } = error as { code?: string; message: string };
      // Codes that our own database functions raise on purpose. See 0001_foundation.sql.
      if (code === '28000') return problem(401, 'Sign in again', code);
      if (code === '55000') return problem(409, message, code);
      console.error(error);
      return problem(500, 'Something went wrong on the server');
    }
  };
}

const problem = (status: number, message: string, code?: string) =>
  Response.json({ code, message }, { status, headers: { 'cache-control': 'no-store' } });

export async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Refused(413, 'Too much data at once');
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new Refused(400, 'The request is not complete');
  }
}

/** Runs one statement as the signed-in user, under row level security. */
export async function asOwner(request: Request, sql: string, params: unknown[] = []) {
  const session = await (await auth()).api.getSession({ headers: request.headers });
  if (!session) throw new Refused(401, 'Sign in first');
  return (await database()).transaction(async (run) => {
    await run('set local role authenticated');
    await run("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: session.user.id })]);
    return run(sql, params);
  });
}
