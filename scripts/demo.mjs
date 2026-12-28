// A copy to try things in: npm run demo
// It has a test login and sample data, and keeps them in .data-demo. It never opens .data or an online database.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sampleData } from './sample-data.mjs';

const PORT = 5210;
const url = `http://localhost:${PORT}`;
const owner = { email: 'test@example.com', name: 'Test User', password: 'personal-os-test' };
const next = join('node_modules', 'next', 'dist', 'bin', 'next');
const root = process.cwd();
if (!existsSync(join(root, 'scripts', 'demo.mjs'))) throw new Error('Run this in the personal-os folder.');
if (await fetch(url).then(() => true, () => false)) {
  console.error(`Something is already running at ${url}. Close it first.`);
  process.exit(1);
}

const newest = (path) => (statSync(path).isDirectory() ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name)))) : statSync(path).mtimeMs);
const built = existsSync('.next/BUILD_ID') ? statSync('.next/BUILD_ID').mtimeMs : 0;
if (['app', 'src', 'server', 'database', 'public', 'next.config.ts', 'proxy.ts', 'package-lock.json'].some((path) => newest(path) > built)) {
  console.log('Preparing the app.');
  if (spawnSync(process.execPath, [next, 'build'], { stdio: 'inherit' }).status !== 0) process.exit(1);
}

const dataDir = join(root, '.data-demo');
rmSync(dataDir, { recursive: true, force: true });
// The empty DATABASE_URL wins over the one in .env, so this can only use the folder above.
const env = { ...process.env, DATABASE_URL: '', DATA_DIR: dataDir, APP_URL: url, BETTER_AUTH_SECRET: 'only-for-the-test-copy-on-this-computer', DEMO: '1' };
const server = spawn(process.execPath, [next, 'start', '-H', 'localhost', '-p', String(PORT)], { env, stdio: ['ignore', 'ignore', 'inherit'] });
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill());

let cookie = '';
async function post(path, body) {
  const response = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: url, cookie }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
  cookie ||= response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
  return response.json();
}

try {
  for (let i = 0; !(await fetch(url).then(() => true, () => false)); i++) {
    if (i > 100) throw new Error('The app did not start.');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const { user } = await post('/api/auth/sign-up/email', owner);
  const mutations = sampleData(new Date()).map(({ entity, id, at, ...patch }) => ({
    mutation_id: crypto.randomUUID(), entity, record_id: id, base: null, patch: { ...patch, deleted_at: null }, edited_at: at ?? new Date().toISOString(),
  }));
  // The server takes up to 200 changes at once.
  for (let i = 0; i < mutations.length; i += 100) {
    const results = await post('/api/sync/push', { owner: user.id, mutations: mutations.slice(i, i + 100), epoch: null });
    const refused = results.find((r) => r.status === 'rejected');
    if (refused) throw new Error(`Sample data was refused: ${refused.error}`);
  }
  console.log(`\nThe test copy is at ${url}\nEmail:    ${owner.email}\nPassword: ${owner.password}\n\nPress Ctrl+C to stop it.\n`);
} catch (error) {
  console.error(error.message);
  server.kill();
}
