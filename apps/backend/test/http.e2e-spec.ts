import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Public } from '../src/common/auth/decorators';
import { PrismaService } from '../src/prisma/prisma.service';

class ProbeDto {
  @IsString()
  name!: string;
}

@Public()
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body() dto: ProbeDto): ProbeDto {
    return dto;
  }
}

interface ResponseBody {
  data?: unknown;
  error?: { code: string; details?: { field: string }[]; requestId: string };
  paths?: Record<string, unknown>;
}

const bodyOf = (res: { body: unknown }) => res.body as ResponseBody;

describe('HTTP baseline', () => {
  let app: INestApplication<App>;
  const queryRaw = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: queryRaw })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => queryRaw.mockResolvedValue([{ ok: 1 }]));

  it('reports health with the database reachable', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.status).toBe(200);
    expect(bodyOf(res).data).toMatchObject({ status: 'ok', db: 'ok' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns 503 when the database ping fails', async () => {
    queryRaw.mockRejectedValue(new Error('down'));
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.status).toBe(503);
    expect(bodyOf(res).data).toMatchObject({ status: 'degraded', db: 'down' });
  });

  it('echoes a safe X-Request-Id and replaces an unsafe one', async () => {
    const server = app.getHttpServer();
    const safe = await request(server)
      .get('/api/health')
      .set('X-Request-Id', 'abc-123');
    expect(safe.headers['x-request-id']).toBe('abc-123');
    const unsafe = await request(server)
      .get('/api/health')
      .set('X-Request-Id', 'has spaces');
    expect(unsafe.headers['x-request-id']).not.toBe('has spaces');
  });

  it('wraps unknown routes in the error envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(bodyOf(res).error).toMatchObject({
      code: 'NOT_FOUND',
      requestId: res.headers['x-request-id'],
    });
  });

  it('rejects unknown and invalid body properties', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe')
      .send({ name: 5, organizationId: 'x' });
    expect(res.status).toBe(400);
    expect(bodyOf(res).error?.code).toBe('VALIDATION_FAILED');
    const fields = bodyOf(res).error?.details?.map((problem) => problem.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'organizationId']));
  });

  it('reports malformed JSON as a validation error', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/probe')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(res.status).toBe(400);
    expect(bodyOf(res).error?.code).toBe('VALIDATION_FAILED');
  });

  it('sends security headers, CORS for allowed origins only, and API docs', async () => {
    const server = app.getHttpServer();
    const allowed = await request(server)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
    const other = await request(server)
      .get('/api/health')
      .set('Origin', 'http://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
    const docs = await request(server).get('/api/docs-json');
    expect(bodyOf(docs).paths?.['/api/health']).toBeDefined();
  });
});
