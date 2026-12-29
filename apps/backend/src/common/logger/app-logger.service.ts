import { LoggerService } from '@nestjs/common';
import { logger, scrubText } from './logger';

/** Routes Nest's own logging through the structured, redacting logger. */
export class AppLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    logger.info({ context }, this.text(message));
  }

  warn(message: unknown, context?: string): void {
    logger.warn({ context }, this.text(message));
  }

  error(message: unknown, stack?: string, context?: string): void {
    logger.error(
      { context, stack: stack ? scrubText(stack) : undefined },
      this.text(message),
    );
  }

  debug(message: unknown, context?: string): void {
    logger.debug({ context }, this.text(message));
  }

  private text(message: unknown): string {
    return scrubText(
      typeof message === 'string' ? message : JSON.stringify(message),
    );
  }
}
