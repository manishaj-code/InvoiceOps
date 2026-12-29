import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import type { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import {
  MAIL_PROVIDER,
  MailProvider,
} from '../../src/email-intake/providers/mail-provider';
import { StorageService } from '../../src/storage/storage.service';
import { MemoryStorage } from './memory-storage';

const unlimited: ThrottlerStorage = {
  increment: () =>
    Promise.resolve({
      totalHits: 1,
      timeToExpire: 0,
      isBlocked: false,
      timeToBlockExpire: 0,
    }),
};

/** Boots the real application; rate limiting is off unless a test wants it. */
export async function createTestApp(
  options: {
    rateLimit?: boolean;
    storage?: MemoryStorage;
    mailProvider?: MailProvider;
  } = {},
): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(StorageService)
    .useValue(options.storage ?? new MemoryStorage());
  if (options.mailProvider) {
    builder.overrideProvider(MAIL_PROVIDER).useValue(options.mailProvider);
  }
  if (!options.rateLimit) {
    builder.overrideProvider(ThrottlerStorage).useValue(unlimited);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}
