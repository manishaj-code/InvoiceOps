// A stand-in AI document service on a local port. It returns obviously synthetic
// data and records the calls, so tests can check what the worker actually sent.
import { createServer, IncomingMessage, Server } from 'node:http';

/** Override with FAKE_AI_PORT when another run already holds the default. */
export const FAKE_AI_PORT = Number(process.env.FAKE_AI_PORT ?? 18765);

export interface FakeCall {
  method: string;
  path: string;
  secret: string | undefined;
  body: string;
}

type Reply = { status: number; body: unknown };

const ok = (body: unknown): Reply => ({ status: 200, body });

export const fakeError = (
  status: number,
  code: string,
  retryable: boolean,
): Reply => ({
  status,
  body: {
    error: { code, message: `Fake ${code}`, details: { retryable } },
  },
});

export const fakeResult = {
  providerMode: 'DEMO',
  pageCount: 1,
  fields: [
    {
      ref: 'd1-s1',
      fieldKey: 'amount.total',
      label: 'Total',
      rawText: '100.00',
      type: 'TOTAL',
      page: 1,
      bbox: null,
      polygon: null,
      confidence: null,
      currency: null,
    },
  ],
  lineItems: [],
  warnings: [],
  rawPages: [{ synthetic: true }],
};

/** The local pipeline answers in one call with the complete result. */
export const fakeLocalResponse = {
  providerMode: 'LOCAL',
  engine: { name: 'fake-local', version: '0', ocr: null },
  complete: true,
  pageCount: 1,
  warnings: [],
  mapped: {
    ...fakeResult,
    providerMode: 'LOCAL',
    // Exact text from a PDF text layer, as the local pipeline reports it.
    fields: fakeResult.fields.map((f) => ({ ...f, origin: 'TEXT_LAYER' })),
  },
};

/** What the model answers when asked to read a question: one of the offered intents, or none. */
export const fakeInterpretation = (
  intent: string | null,
  params: Record<string, string> = {},
  clarification: string | null = null,
): Reply =>
  ok({
    providerMode: 'LIVE',
    interpretation: {
      intent,
      params,
      clarification,
      meta: { modelId: 'fake-model' },
    },
  });

const defaults = () => ({
  health: ok({ mode: 'demo' }),
  interpret: fakeInterpretation(null),
  local: ok(fakeLocalResponse),
  start: ok({
    providerJobId: 'fake-job-1',
    operation: 'DEMO_FIXTURE',
    providerMode: 'DEMO',
    stagingKey: 'staging/fake/key.pdf',
  }),
  poll: ok({
    status: 'SUCCEEDED',
    providerMode: 'DEMO',
    complete: true,
    warnings: [],
    mapped: fakeResult,
  }),
  normalize: ok({
    providerMode: 'DEMO',
    normalization: {
      fields: [{ fieldKey: 'amount.total', normalizedValue: '100.00' }],
      meta: { modelId: 'fake', region: 'none', promptVersion: 'test' },
    },
  }),
  remove: ok({ deleted: true }),
});

export const pending = ok({
  status: 'IN_PROGRESS',
  providerMode: 'DEMO',
  complete: false,
  warnings: [],
  mapped: null,
});

export class FakeAiService {
  calls: FakeCall[] = [];
  replies = defaults();
  private server?: Server;

  reset(): void {
    this.calls = [];
    this.replies = defaults();
  }

  callsTo(method: string, fragment: string): FakeCall[] {
    return this.calls.filter(
      (call) => call.method === method && call.path.includes(fragment),
    );
  }

  start(): Promise<void> {
    this.server = createServer((request, response) => {
      void this.read(request).then((body) => {
        const method = request.method ?? '';
        const path = request.url ?? '';
        this.calls.push({
          method,
          path,
          secret: request.headers['x-internal-secret'] as string | undefined,
          body,
        });
        const reply = this.route(method, path);
        response.writeHead(reply.status, {
          'Content-Type': 'application/json',
          Connection: 'close',
        });
        response.end(JSON.stringify(reply.body));
      });
    });
    return new Promise((resolve) =>
      this.server!.listen(FAKE_AI_PORT, '127.0.0.1', resolve),
    );
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server!.close(() => resolve()));
  }

  private route(method: string, path: string): Reply {
    if (path === '/health') return this.replies.health;
    if (path.startsWith('/internal/local/')) return this.replies.local;
    if (path === '/internal/bedrock/interpret') return this.replies.interpret;
    if (path.includes('bedrock')) return this.replies.normalize;
    if (method === 'DELETE') return this.replies.remove;
    return method === 'POST' ? this.replies.start : this.replies.poll;
  }

  private async read(request: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  }
}
