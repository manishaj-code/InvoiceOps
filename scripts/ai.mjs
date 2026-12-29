// Runs the AI service's virtualenv Python on any OS.
// Usage: node scripts/ai.mjs <python args...>  |  node scripts/ai.mjs setup
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const serviceDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'services', 'ai-document-service');
const venvPython = join(serviceDir, '.venv', ...(windows ? ['Scripts', 'python.exe'] : ['bin', 'python']));

function run(command, args) {
  const result = spawnSync(command, args, { cwd: serviceDir, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const args = process.argv.slice(2);
if (args[0] === 'setup') {
  const [command, prefix] = windows ? ['py', ['-3.13']] : ['python3', []];
  if (!existsSync(venvPython)) run(command, [...prefix, '-m', 'venv', '.venv']);
  run(venvPython, ['-m', 'pip', 'install', '-r', 'requirements-dev.txt']);
  // Optional libraries of the local (AWS_LIVE=no) pipeline; its tests skip without them.
  run(venvPython, ['-m', 'pip', 'install', '-r', 'requirements-local.txt']);
} else if (!existsSync(venvPython)) {
  console.error('AI service virtualenv missing. Run: npm run setup:ai');
  process.exit(1);
} else {
  run(venvPython, args);
}
