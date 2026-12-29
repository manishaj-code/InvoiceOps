// `npm run live:accuracy`: runs the demo PDFs through a RUNNING backend and
// compares the extraction with `demo/invoices/labels.json` (ground truth taken
// from what is printed on each PDF, see `gen-demo-assets.ts`).
//
// It reports a result as LIVE (AWS) or LOCAL (AWS_LIVE=no, no AWS) only when the
// extraction really came from that pipeline. Against the demo adapter the output
// is labelled NOT LIVE and must not be quoted as accuracy.
//
// ACCURACY_DIR (default demo/invoices) is a folder of PDFs or images with a
// labels.json of the same shape: use it for scans or real documents. Besides the
// exact match, a second column counts values equal ignoring spaces, because OCR
// sometimes loses them; both are reported, never merged.
//
// Env: API_URL (default http://localhost:3000/api), ACCURACY_EMAIL,
// ACCURACY_PASSWORD (default: the seeded accountant and SEED_DEMO_PASSWORD or
// the documented demo password).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const api = process.env.API_URL ?? 'http://localhost:3000/api';
const email = process.env.ACCURACY_EMAIL ?? 'accountant@demo.invoiceops.test';
const password =
  process.env.ACCURACY_PASSWORD ?? process.env.SEED_DEMO_PASSWORD ?? 'Demo#12345';
const dir = process.env.ACCURACY_DIR ?? join(root, 'demo', 'invoices');
const labels = JSON.parse(readFileSync(join(dir, 'labels.json'), 'utf8'));
const MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const POLL_MS = 3000;
const TIMEOUT_MS = 5 * 60 * 1000;

async function call(path, init = {}, token) {
  const res = await fetch(`${api}${path}`, {
    ...init,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body.error ?? {};
    throw new Error(`${init.method ?? 'GET'} ${path} -> ${res.status} ${e.code ?? ''} ${e.message ?? ''}`);
  }
  return body.data;
}

/** Money and numbers compare as text with separators and trailing zeros removed (no floats). */
function canonical(key, value) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (key.startsWith('amount.')) {
    const plain = text.replace(/,/g, '');
    return plain.includes('.') ? plain.replace(/0+$/, '').replace(/\.$/, '') : plain;
  }
  return text;
}

async function waitForResult(id, token) {
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    const job = await call(`/invoices/${id}/job`, {}, token);
    if (job.processingStatus === 'SUCCEEDED' || job.processingStatus === 'FAILED') {
      return job;
    }
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${id}`);
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

const login = await call('/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
const token = login.accessToken;

const totals = new Map(); // fieldKey -> {ok, okLoose, n}
const misses = [];
const modes = new Set();
let documents = 0;
let failedDocs = 0;

for (const [file, expected] of Object.entries(labels)) {
  const form = new FormData();
  form.append(
    'files[]',
    new Blob([readFileSync(join(dir, file))], {
      type: MIME[file.slice(file.lastIndexOf('.')).toLowerCase()] ?? 'application/pdf',
    }),
    file,
  );
  const upload = await call('/invoices/upload', { method: 'POST', body: form }, token);
  const { invoiceId: id, status, error } = upload[0] ?? {};
  if (status !== 'STORED' || !id) {
    throw new Error(`upload of ${file} was not stored: ${error?.message ?? status}`);
  }
  const job = await waitForResult(id, token);
  documents += 1;
  if (job.processingStatus !== 'SUCCEEDED') {
    failedDocs += 1;
    misses.push(`${file}: processing ${job.processingStatus} (${job.latest?.lastError ?? 'no message'})`);
    continue;
  }
  const extraction = await call(`/invoices/${id}/extraction`, {}, token);
  modes.add(extraction.providerMode);
  const byKey = new Map(extraction.fields.map((f) => [f.fieldKey, f]));
  for (const [key, want] of Object.entries(expected)) {
    const got =
      key === 'lineItemCount'
        ? extraction.lineItems.length
        : byKey.get(key)?.currentValue ?? null;
    const ok =
      key === 'lineItemCount'
        ? got === want
        : got !== null && canonical(key, got) === canonical(key, want);
    const entry = totals.get(key) ?? { ok: 0, okLoose: 0, n: 0 };
    entry.n += 1;
    const loose =
      key !== 'lineItemCount' &&
      got !== null &&
      canonical(key, got).replaceAll(' ', '') === canonical(key, want).replaceAll(' ', '');
    if (ok) entry.ok += 1;
    if (ok || loose) entry.okLoose += 1;
    if (!ok) {
      const note = loose ? ' (equal ignoring spaces)' : '';
      misses.push(`${file}: ${key} expected "${want}" got "${got}"${note}`);
    }
    totals.set(key, entry);
  }
}

const only = modes.size === 1 ? [...modes][0] : null;
const label =
  only === 'LIVE'
    ? 'LIVE (AWS)'
    : only === 'LOCAL'
      ? 'LOCAL (no AWS)'
      : `NOT LIVE (${[...modes].join(',') || 'no result'})`;
process.stdout.write(`Provider mode of the results: ${label}\n`);
process.stdout.write(`Documents: ${documents} (${failedDocs} failed processing)\n\n`);
process.stdout.write('field                 exact   of   rate   ignoring spaces\n');
let okAll = 0;
let looseAll = 0;
let nAll = 0;
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1).padStart(6) : '   n/a');
for (const [key, { ok, okLoose, n }] of [...totals].sort()) {
  okAll += ok;
  looseAll += okLoose;
  nAll += n;
  process.stdout.write(
    `${key.padEnd(20)} ${String(ok).padStart(6)} ${String(n).padStart(4)} ${pct(ok, n)}%   ${pct(okLoose, n)}%\n`,
  );
}
process.stdout.write(
  `${'ALL'.padEnd(20)} ${String(okAll).padStart(6)} ${String(nAll).padStart(4)} ${pct(okAll, nAll)}%   ${pct(looseAll, nAll)}%\n`,
);
if (misses.length) process.stdout.write(`\nMisses:\n${misses.map((m) => `  ${m}`).join('\n')}\n`);
