// HTTP client of the internal AI document service (docs/09, internal table).
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Env } from '../common/config/env';
import {
  aiHealthSchema,
  InterpretRequest,
  InterpretResponse,
  interpretResponseSchema,
  jobResultSchema,
  JobResultResponse,
  LocalExtractionResponse,
  localExtractionSchema,
  NormalizeRequest,
  NormalizeResponse,
  normalizeResponseSchema,
  StartJobResponse,
  startJobSchema,
} from './contracts';

/** `message` is safe to show to users; `code` is the service's error code. */
export class AiServiceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export interface LocalExtractionInput {
  data: Buffer;
  mimeType: string;
  jobToken: string;
}

export interface StartExpenseInput {
  data: Buffer;
  fileName: string;
  mimeType: string;
  jobToken: string;
  jobTag: string;
}

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
const retryDetailSchema = z.object({ retryable: z.boolean() });

const CALL_TIMEOUT_MS = 60_000;
// Covers the model's own timeout and retries, plus one repair attempt.
const NORMALIZE_TIMEOUT_MS = 180_000;
const HEALTH_TIMEOUT_MS = 2_000;
// A person is waiting for the answer: the model's own timeout is 30 s, so give up a little later.
const INTERPRET_TIMEOUT_MS = 45_000;
// The AI service stops a local extraction at its own limit; waiting a little longer lets it
// answer with its reason instead of this client giving up first.
const LOCAL_TIMEOUT_MARGIN_MS = 15_000;

const UNAVAILABLE = 'AI_SERVICE_UNAVAILABLE';

@Injectable()
export class AiClient {
  private readonly logger = new Logger(AiClient.name);
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly localTimeoutMs: number;

  constructor(config: ConfigService<Env, true>) {
    this.baseUrl = config
      .get('AI_SERVICE_URL', { infer: true })
      .replace(/\/$/, '');
    this.secret = config.get('INTERNAL_SERVICE_SECRET', { infer: true }) ?? '';
    this.localTimeoutMs =
      config.get('LOCAL_EXTRACT_TIMEOUT_SECONDS', { infer: true }) * 1000 +
      LOCAL_TIMEOUT_MARGIN_MS;
  }

  /** Local pipeline (AWS_LIVE=no): the document is the raw body; the answer is complete. */
  extractLocal(input: LocalExtractionInput): Promise<LocalExtractionResponse> {
    const query = new URLSearchParams({
      jobToken: input.jobToken,
      mimeType: input.mimeType,
    });
    return this.call(
      `/internal/local/extractions?${query.toString()}`,
      localExtractionSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(input.data),
      },
      this.localTimeoutMs,
    );
  }

  startExpenseJob(input: StartExpenseInput): Promise<StartJobResponse> {
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array(input.data)], { type: input.mimeType }),
      input.fileName,
    );
    form.set('jobToken', input.jobToken);
    form.set('mimeType', input.mimeType);
    form.set('jobTag', input.jobTag);
    return this.call('/internal/textract/expense-jobs', startJobSchema, {
      method: 'POST',
      body: form,
    });
  }

  getExpenseJob(providerJobId: string): Promise<JobResultResponse> {
    return this.call(
      `/internal/textract/expense-jobs/${encodeURIComponent(providerJobId)}`,
      jobResultSchema,
    );
  }

  async deleteStaging(providerJobId: string, key: string): Promise<void> {
    await this.call(
      `/internal/textract/expense-jobs/${encodeURIComponent(providerJobId)}/staging?key=${encodeURIComponent(key)}`,
      z.object({ deleted: z.boolean() }),
      { method: 'DELETE' },
    );
  }

  normalize(request: NormalizeRequest): Promise<NormalizeResponse> {
    return this.call(
      '/internal/bedrock/normalize',
      normalizeResponseSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
      NORMALIZE_TIMEOUT_MS,
    );
  }

  /** Live mode only: the AI service refuses with AWS_DISABLED in local mode. */
  interpret(request: InterpretRequest): Promise<InterpretResponse> {
    return this.call(
      '/internal/bedrock/interpret',
      interpretResponseSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      },
      INTERPRET_TIMEOUT_MS,
    );
  }

  health(): Promise<z.infer<typeof aiHealthSchema>> {
    return this.call('/health', aiHealthSchema, {}, HEALTH_TIMEOUT_MS);
  }

  private async call<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
    timeoutMs: number = CALL_TIMEOUT_MS,
  ): Promise<T> {
    let response: Response;
    let body: unknown;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers: { ...init.headers, 'X-Internal-Secret': this.secret },
        signal: AbortSignal.timeout(timeoutMs),
      });
      body = await response.json().catch(() => null);
    } catch (error) {
      this.logger.warn(`AI service unreachable: ${(error as Error).message}`);
      throw new AiServiceError(
        UNAVAILABLE,
        'The document service is unavailable',
        true,
      );
    }
    if (!response.ok) throw this.failure(response.status, body);

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      this.logger.error(
        `Unexpected AI service response: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`,
      );
      throw new AiServiceError(
        UNAVAILABLE,
        'The document service returned an unexpected response',
        false,
      );
    }
    return parsed.data;
  }

  private failure(status: number, body: unknown): AiServiceError {
    const parsed = errorSchema.safeParse(body);
    if (!parsed.success) {
      return new AiServiceError(
        UNAVAILABLE,
        'The document service is unavailable',
        status >= 500,
      );
    }
    const { code, message, details } = parsed.data.error;
    const detail = retryDetailSchema.safeParse(details);
    this.logger.warn(`AI service refused a call: ${status} ${code}`);
    return new AiServiceError(
      code,
      message,
      detail.success ? detail.data.retryable : status >= 500,
    );
  }
}
