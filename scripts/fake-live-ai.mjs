// A stand-in for "AWS_LIVE=yes" in browser tests (E2E_PIPELINE=fake-live). No AWS, no model:
// it forwards everything to a real AI service that has AWS off (local or demo mode), except that /health reports
// `live` and the interpret route answers from the short table below. It proves the screens work
// with a language-model interpreter; it says nothing about how Bedrock reads a question.
//
// Usage: node scripts/fake-live-ai.mjs <port> <upstream port>
import { createServer } from 'node:http';

const [port, upstreamPort] = process.argv.slice(2).map(Number);
const upstream = `http://127.0.0.1:${upstreamPort}`;

const INTENTS = [
  [/status/i, 'show_upload_status'],
  [/match rate calculated/i, 'explain_term', { term: 'match_rate' }],
  [/bank statement/i, 'show_reconciliation'],
  [/duplicate/i, 'show_duplicates'],
  [/pending reconciliation/i, 'kpi_pending_reconciliation'],
  [/monthly invoice volume/i, 'kpi_monthly_invoices'],
];

/** Refuses to stand in front of anything that could reach AWS. */
async function upstreamHealth() {
  const health = await (await fetch(`${upstream}/health`)).json();
  if (health.awsLive || !['demo', 'local'].includes(health.mode)) {
    throw new Error(`The AI service behind the fake must have AWS off, but it is in ${health.mode} mode`);
  }
  return health;
}

function reply(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function handle(request, response) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);

  if (request.url === '/health') {
    return reply(response, 200, { ...(await upstreamHealth()), mode: 'live' });
  }
  if (request.url === '/internal/bedrock/interpret') {
    const { question } = JSON.parse(body.toString('utf8'));
    const [, intent = null, params = {}] = INTENTS.find(([pattern]) => pattern.test(question)) ?? [];
    return reply(response, 200, {
      providerMode: 'LIVE',
      interpretation: { intent, params, clarification: null, meta: { modelId: 'fake-model' } },
    });
  }

  await upstreamHealth();
  const { host, connection, 'content-length': length, ...headers } = request.headers;
  const answer = await fetch(`${upstream}${request.url}`, {
    method: request.method,
    headers,
    body: body.length ? body : undefined,
  });
  return reply(response, answer.status, await answer.text());
}

createServer((request, response) => {
  handle(request, response).catch((error) =>
    reply(response, 502, { error: { code: 'FAKE_AI_FAILED', message: error.message } }),
  );
}).listen(port);
