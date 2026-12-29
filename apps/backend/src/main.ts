import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import type { Env } from './common/config/env';
import { AppLogger } from './common/logger/app-logger.service';
import { logger, scrubText } from './common/logger/logger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: new AppLogger(),
    abortOnError: false,
  });
  configureApp(app);
  const port = app
    .get<ConfigService<Env, true>>(ConfigService)
    .get('PORT', { infer: true });
  await app.listen(port);
  logger.info({ port }, 'InvoiceOps API listening');
}

bootstrap().catch((error: Error) => {
  logger.fatal(scrubText(error.message));
  process.exit(1);
});
