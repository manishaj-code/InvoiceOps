// Connects each job stage to its handler.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../common/config/env';
import { StageRegistry } from '../worker/stage-registry';
import { CleanupStage } from './cleanup.stage';
import { LocalExtractStage } from './local-extract.stage';
import { NormalizeStage } from './normalize.stage';
import { PersistStage } from './persist.stage';
import { PollTextractStage } from './poll-textract.stage';
import { StartTextractStage } from './start-textract.stage';

@Injectable()
export class Pipeline implements OnModuleInit {
  constructor(
    private readonly stages: StageRegistry,
    private readonly start: StartTextractStage,
    private readonly localExtract: LocalExtractStage,
    private readonly config: ConfigService<Env, true>,
    private readonly poll: PollTextractStage,
    private readonly normalize: NormalizeStage,
    private readonly persist: PersistStage,
    private readonly cleanup: CleanupStage,
  ) {}

  onModuleInit(): void {
    // AWS_LIVE=no replaces only the start stage; unset or yes keeps the AWS stages as they were.
    const first =
      this.config.get('AWS_LIVE', { infer: true }) === 'no'
        ? this.localExtract
        : this.start;
    this.stages.register('STAGE_S3', first);
    this.stages.register('START_TEXTRACT', first);
    this.stages.register('POLL_TEXTRACT', this.poll);
    this.stages.register('NORMALIZE', this.normalize);
    this.stages.register('PERSIST', this.persist);
    this.stages.register('CLEANUP', this.cleanup);
  }
}
