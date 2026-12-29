import { Injectable } from '@nestjs/common';
import { ProviderMode } from '@prisma/client';
import { AiClient } from './ai-client';

export type ProviderStatus = ProviderMode | 'UNKNOWN';

export type QuestionModel = 'bedrock' | 'groq' | null;

const CACHE_MS = 30_000;

@Injectable()
export class ProviderStatusService {
  private cached?: {
    mode: ProviderStatus;
    questionModel: QuestionModel;
    until: number;
  };

  constructor(private readonly ai: AiClient) {}

  /** UNKNOWN when the service cannot be asked; that answer is not cached. */
  async mode(): Promise<ProviderStatus> {
    return (await this.read())?.mode ?? 'UNKNOWN';
  }

  /** The language model that reads questions, or null when the rules do. */
  async questionModel(): Promise<QuestionModel> {
    return (await this.read())?.questionModel ?? null;
  }

  private async read() {
    if (this.cached && this.cached.until > Date.now()) return this.cached;
    try {
      const { mode, questionModel } = await this.ai.health();
      const value =
        mode === 'demo' ? 'DEMO' : mode === 'local' ? 'LOCAL' : 'LIVE';
      this.cached = {
        mode: value,
        questionModel: questionModel ?? (value === 'LIVE' ? 'bedrock' : null),
        until: Date.now() + CACHE_MS,
      };
      return this.cached;
    } catch {
      return undefined;
    }
  }
}
