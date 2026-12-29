// The chat has no message limit, while the rest of the app keeps its own. No database: the
// real rate-limit guard runs in front of the controller with a limit of one request.
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AssistantChatController } from './assistant-chat.controller';
import { ChatService } from './chat/chat.service';
import { InterpreterService } from './chat/interpreter/interpreter.service';
import { HistoryService } from './history/history.service';

describe('assistant chat rate limit', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1 }])],
      controllers: [AssistantChatController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: ChatService, useValue: { reply: () => ({ cards: [] }) } },
        { provide: InterpreterService, useValue: { kind: () => 'rules' } },
        { provide: HistoryService, useValue: { record: () => undefined } },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it('answers any number of messages', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post('/assistant/chat')
        .send({ message: 'hi' })
        .expect(200);
    }
  });

  it('leaves the limit on the other routes', async () => {
    const get = () =>
      request(app.getHttpServer()).get('/assistant/suggestions');
    await get().expect(200);
    await get().expect(429);
  });
});
