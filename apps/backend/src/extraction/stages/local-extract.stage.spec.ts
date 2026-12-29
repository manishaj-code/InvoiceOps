import { Readable } from 'node:stream';
import { ProcessingJob } from '@prisma/client';
import { AiServiceError } from '../ai-client';
import { NonRetryableJobError, RetryableJobError } from '../worker/job-types';
import { LocalExtractStage, localJobId } from './local-extract.stage';

const job = (over: Partial<ProcessingJob> = {}): ProcessingJob =>
  ({
    id: 'job-1',
    organizationId: 'org-1',
    invoiceId: 'inv-1',
    attempt: 1,
    jobToken: 'token-1',
    startedAt: new Date(),
    ...over,
  }) as ProcessingJob;

const response = (over: object = {}) => ({
  providerMode: 'LOCAL' as const,
  engine: { name: 'pdfplumber', version: '1', ocr: null },
  complete: true,
  pageCount: 2,
  warnings: [],
  mapped: { providerMode: 'LOCAL', pageCount: 2, fields: [] },
  ...over,
});

function setup(
  options: {
    stored?: boolean;
    document?: object | null;
    extract?: () => Promise<unknown>;
    maxWaitSeconds?: number;
  } = {},
) {
  const saved: unknown[] = [];
  const calls: string[] = [];
  const stage = new LocalExtractStage(
    {
      invoiceDocument: {
        findFirst: () =>
          Promise.resolve(
            options.document === undefined
              ? { storageKey: 'k', mimeType: 'application/pdf' }
              : options.document,
          ),
      },
    } as never,
    {
      getStream: () => {
        calls.push('download');
        return Promise.resolve(Readable.from([Buffer.from('%PDF-1.4')]));
      },
    } as never,
    {
      extractLocal: () => {
        calls.push('extract');
        return (options.extract ?? (() => Promise.resolve(response())))();
      },
    } as never,
    {
      hasCompleteLocalResult: () => Promise.resolve(options.stored ?? false),
      saveResult: (...args: unknown[]) => {
        saved.push(args);
        return Promise.resolve();
      },
    } as never,
    { get: () => options.maxWaitSeconds ?? 600 } as never,
  );
  return { stage, saved, calls };
}

const failure = (code: string, retryable: boolean) =>
  new AiServiceError(code, `message for ${code}`, retryable);

describe('LocalExtractStage', () => {
  it('saves the complete result and goes straight to NORMALIZE (no polling)', async () => {
    const { stage, saved } = setup();

    const outcome = await stage.run(job());

    expect(outcome).toEqual({
      type: 'next',
      stage: 'NORMALIZE',
      patch: {
        providerJobId: 'local-token-1',
        providerMode: 'LOCAL',
        deadlineAt: null,
      },
    });
    const [[saveJob, , complete]] = saved as [
      [ProcessingJob, unknown, boolean],
    ];
    expect(saveJob.providerJobId).toBe(localJobId(job()));
    expect(complete).toBe(true);
  });

  it('does not read the document again when a complete result is already stored', async () => {
    const { stage, saved, calls } = setup({ stored: true });

    expect((await stage.run(job())).type).toBe('next');
    expect(calls).toEqual([]);
    expect(saved).toEqual([]);
  });

  it.each(['LOCAL_BUSY', 'LOCAL_IN_PROGRESS'])(
    'defers on %s instead of failing the try',
    async (code) => {
      const { stage, saved } = setup({
        extract: () => Promise.reject(failure(code, true)),
      });

      expect(await stage.run(job())).toMatchObject({
        type: 'wait',
        delayMs: 5_000,
      });
      expect(saved).toEqual([]);
    },
  );

  it('stops waiting for a busy service after the provider wait limit', async () => {
    const { stage } = setup({
      maxWaitSeconds: 30,
      extract: () => Promise.reject(failure('LOCAL_BUSY', true)),
    });
    const old = job({ startedAt: new Date(Date.now() - 31_000) });

    await expect(stage.run(old)).rejects.toBeInstanceOf(NonRetryableJobError);
  });

  it('passes the service retry decision on for every other failure', async () => {
    const permanent = setup({
      extract: () => Promise.reject(failure('LOCAL_TOO_MANY_PAGES', false)),
    });
    await expect(permanent.stage.run(job())).rejects.toBeInstanceOf(
      NonRetryableJobError,
    );
    const transient = setup({
      extract: () => Promise.reject(failure('LOCAL_WORKER_FAILED', true)),
    });
    await expect(transient.stage.run(job())).rejects.toBeInstanceOf(
      RetryableJobError,
    );
  });

  it.each([
    ['not complete', { complete: false }],
    ['no pages', { pageCount: 0 }],
  ])('never saves a result that is %s', async (_label, over) => {
    const { stage, saved } = setup({
      extract: () => Promise.resolve(response(over)),
    });

    await expect(stage.run(job())).rejects.toBeInstanceOf(NonRetryableJobError);
    expect(saved).toEqual([]);
  });

  it('fails without retry when the invoice has no stored document', async () => {
    const { stage, calls } = setup({ document: null });

    await expect(stage.run(job())).rejects.toBeInstanceOf(NonRetryableJobError);
    expect(calls).toEqual([]);
  });
});
