// Looks for leaked secrets (docs/20): node scripts/secret-scan.mjs [logFileOrDir ...]
// Searches the built frontend, the files git tracks and any logs given for the
// secret VALUES in .env, and the frontend bundle for secret variable names.
// Prints where something was found, never the value. Exit code 1 on a finding.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const SECRET_NAMES = [
  'DATABASE_URL',
  'DIRECT_URL',
  'DATABASE_URL_TEST',
  'JWT_SECRET',
  'INTERNAL_SERVICE_SECRET',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
];
const NAMES_FORBIDDEN_IN_BUNDLE = /SUPABASE_|AWS_SECRET|JWT_SECRET|INTERNAL_SERVICE_SECRET/;
const BUNDLE = 'apps/frontend/dist';
const MIN_LENGTH = 12;

const env = parseEnv(readFileSync('.env', 'utf8'));
const secrets = SECRET_NAMES.flatMap((name) => {
  const value = env[name] ?? '';
  const found = value.length >= MIN_LENGTH ? [[name, value]] : [];
  // A connection string's password is a secret on its own.
  const password = /^postgres(?:ql)?:\/\/[^:/]+:(.+)@[^@]+$/.exec(value)?.[1];
  if (password && password.length >= MIN_LENGTH) found.push([`${name} password`, password]);
  return found;
});

const filesUnder = (path) =>
  statSync(path).isDirectory()
    ? readdirSync(path).flatMap((entry) => filesUnder(join(path, entry)))
    : [path];

if (!existsSync(BUNDLE)) throw new Error(`${BUNDLE} is missing: run npm run build first`);
const bundle = filesUnder(BUNDLE);
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => file && existsSync(file));
const logs = process.argv.slice(2).flatMap(filesUnder);

const findings = [];
for (const file of new Set([...bundle, ...tracked, ...logs])) {
  const text = readFileSync(file, 'utf8');
  for (const [name, value] of secrets) {
    if (text.includes(value)) findings.push(`${file}: value of ${name}`);
  }
}
for (const file of bundle) {
  const name = NAMES_FORBIDDEN_IN_BUNDLE.exec(readFileSync(file, 'utf8'))?.[0];
  if (name) findings.push(`${file}: secret variable name ${name}`);
}

console.log(
  `Secrets checked: ${secrets.length}; bundle files: ${bundle.length}; ` +
    `tracked files: ${tracked.length}; log files: ${logs.length}`,
);
for (const finding of findings) console.log('FOUND', finding);
console.log(findings.length ? `${findings.length} finding(s)` : 'No leaks found');
process.exitCode = findings.length ? 1 : 0;
