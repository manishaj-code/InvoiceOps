import { Injectable } from '@nestjs/common';
import { JobStage } from '@prisma/client';
import type { StageHandler } from './job-types';

@Injectable()
export class StageRegistry {
  private readonly handlers = new Map<JobStage, StageHandler>();

  register(stage: JobStage, handler: StageHandler): void {
    this.handlers.set(stage, handler);
  }

  get(stage: JobStage): StageHandler {
    const handler = this.handlers.get(stage);
    if (!handler) throw new Error(`No handler is registered for ${stage}`);
    return handler;
  }
}
