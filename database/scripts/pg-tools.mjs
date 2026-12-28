import { spawn } from 'node:child_process';
import { fail } from './lib.mjs';

/** Passes the connection through the environment, so the password never shows in process lists. */
export function connectionEnv(connectionString) {
  const url = new URL(connectionString);
  const env = {
    ...process.env,
    PGHOST: decodeURIComponent(url.hostname),
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
  };
  const sslmode = url.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

/** Runs a PostgreSQL tool and returns what it printed. */
export function run(command, args, { env, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let errors = '';
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => (errors += chunk));
    child.on('error', (error) => {
      if (error.code === 'ENOENT') fail(`${command} is not installed. On a Mac: brew install libpq && brew link --force libpq`);
      reject(error);
    });
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${command} failed: ${errors.trim()}`)),
    );
    child.stdin.on('error', () => {}); // the exit code reports it
    child.stdin.end(input);
  });
}
