// `npm run test:e2e`: the 25-step demo (docs/27) in a real browser.
//
// Safety: the run resets and seeds demo data, so it only ever targets the
// `invoiceops_test` schema (DATABASE_URL_TEST, same guard as the integration
// tests) and the AI service in DEMO mode. It never touches the `public` schema.
// Needs `npm run build` first (backend dist and frontend dist) and Chrome or Edge.
//
// E2E_PIPELINE=local starts the AI service with AWS_LIVE=no (the local pipeline: no AWS
// credentials or calls) instead of the demo adapter. E2E_PIPELINE=fake-live puts a stand-in that
// reports mode live in front of the local pipeline (scripts/fake-live-ai.mjs; no AWS calls; its
// upstream port is E2E_AI_UPSTREAM_PORT, default 8001). E2E_RUN_SCRIPT=<file.mjs> runs that script
// against the started stack instead of the browser tests (used for accuracy runs).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { assertTestDatabaseUrl } = require('./test-db-url.cjs');
const windows = process.platform === 'win32';
const bin = (...parts) => join(root, 'node_modules', ...parts);

/** Minimal .env reader (the services read the file themselves). */
function dotenv() {
  const out = {};
  for (const line of readFileSync(join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

const file = dotenv();
const testUrl = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST ?? file.DATABASE_URL_TEST);
// Ports and the frontend build can be moved aside so a run never has to share a machine with a
// dev stack on the default ports (a frontend build bakes in the API address it was built for).
const ports = {
  backend: Number(process.env.E2E_BACKEND_PORT ?? 3000),
  frontend: Number(process.env.E2E_FRONTEND_PORT ?? 5173),
  ai: Number(process.env.E2E_AI_PORT ?? 8000),
  aiUpstream: Number(process.env.E2E_AI_UPSTREAM_PORT ?? 8001),
};
const frontendDist = process.env.E2E_FRONTEND_DIST ?? join(root, 'apps', 'frontend', 'dist');
for (const dist of [join(root, 'apps/backend/dist/main.js'), join(frontendDist, 'index.html')]) {
  if (!existsSync(dist)) {
    console.error(`${dist} is missing. Run: npm run build`);
    process.exit(2);
  }
}

const pipeline = process.env.E2E_PIPELINE ?? 'demo';
if (!['demo', 'local', 'fake-live'].includes(pipeline)) {
  console.error('E2E_PIPELINE must be demo, local or fake-live');
  process.exit(2);
}
const env = {
  ...process.env,
  DATABASE_URL: testUrl,
  DIRECT_URL: testUrl,
  AI_MODE: 'demo',
  LLM_PROVIDER: 'none', // browser tests never call an outside model
  PORT: String(ports.backend),
  AI_SERVICE_URL: `http://localhost:${ports.ai}`,
  CORS_ORIGINS: `http://localhost:${ports.frontend}`,
  E2E_BASE_URL: `http://localhost:${ports.frontend}`,
  E2E_API: `http://localhost:${ports.backend}/api`,
  // The run decides the pipeline, never a switch left in the shell (empty means unset).
  AWS_LIVE: pipeline === 'demo' ? '' : 'no',
  E2E_PIPELINE: pipeline,
};
const children = [];

function stopAll() {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}
process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});

function start(name, args, cwd = root) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.on('error', (e) => console.error(`${name}: ${e.message}`));
  child.stderr.on('data', () => {});
  child.stdout.on('data', () => {});
  children.push(child);
}

async function waitFor(url, label) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} did not become healthy at ${url}`);
}

/** True when something already accepts connections on the port. */
const inUse = (port) =>
  new Promise((resolve) => {
    // "localhost" covers both IPv4 and IPv6 listeners (Vite binds to ::1 only).
    const socket = connect({ port, host: 'localhost' });
    socket.once('connect', () => resolve(true));
    socket.once('error', () => resolve(false));
    socket.setTimeout(2000, () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('connect', () => socket.destroy());
  });

/**
 * The services below must be this run's own, on the test schema. A server that was already
 * running (a dev stack, for one) would answer the health checks and the browser would then
 * drive it, on whatever database it uses, so refuse to start instead.
 */
async function assertPortsFree() {
  const taken = [];
  const wanted = [[ports.backend, 'backend'], [ports.frontend, 'frontend'], [ports.ai, 'AI service']];
  if (pipeline === 'fake-live') wanted.push([ports.aiUpstream, 'AI service behind the fake']);
  for (const [port, name] of wanted) {
    if (await inUse(port)) taken.push(`${port} (${name})`);
  }
  if (taken.length > 0) {
    throw new Error(
      `Port ${taken.join(', ')} already in use. Stop the running dev servers first: this run ` +
        'starts its own services on the test schema and will not drive anything else.',
    );
  }
}

let code = 1;
try {
  await assertPortsFree();
  console.log('E2E: resetting the demo data in the test schema');
  const reset = spawnSync(
    process.execPath,
    [bin('ts-node', 'dist', 'bin.js'), '--project', 'database/seed/tsconfig.json', 'database/seed/cli.ts', '--reset'],
    { cwd: root, env, encoding: 'utf8' },
  );
  if (reset.status !== 0) throw new Error(`seed:reset failed\n${reset.stdout}\n${reset.stderr}`);

  const script = process.env.E2E_RUN_SCRIPT;
  const aiPort = pipeline === 'fake-live' ? ports.aiUpstream : ports.ai;
  start('ai', ['scripts/ai.mjs', '-m', 'uvicorn', 'app.main:app', '--port', String(aiPort), '--no-access-log']);
  if (pipeline === 'fake-live') {
    await waitFor(`http://localhost:${aiPort}/health`, 'AI service behind the fake');
    start('fake-live-ai', ['scripts/fake-live-ai.mjs', String(ports.ai), String(aiPort)]);
  }
  start('backend', ['apps/backend/dist/main.js']);
  if (!script) {
    start(
      'frontend',
      [bin('vite', 'bin', 'vite.js'), 'preview', '--port', String(ports.frontend), '--strictPort', '--outDir', frontendDist],
      join(root, 'apps', 'frontend'),
    );
  }
  await waitFor(`http://localhost:${ports.ai}/health`, 'AI service');
  await waitFor(`http://localhost:${ports.backend}/api/health`, 'backend');
  if (!script) await waitFor(`http://localhost:${ports.frontend}/`, 'frontend');

  console.log(`E2E: pipeline = ${pipeline}`);
  const result = script
    ? spawnSync(process.execPath, [script], {
        cwd: root,
        env: { ...env, API_URL: `http://localhost:${ports.backend}/api` },
        stdio: 'inherit',
      })
    : spawnSync(
        process.execPath,
        [bin('@playwright', 'test', 'cli.js'), 'test', '-c', 'e2e/playwright.config.ts', ...process.argv.slice(2)],
        { cwd: root, env, stdio: 'inherit' },
      );
  code = result.status ?? 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  stopAll();
}
process.exit(code);
