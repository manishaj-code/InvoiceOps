// ALLOW_EMAIL_INTAKE=no: email intake is absent and everything else is untouched.
// Set before AppModule is imported: the environment is validated at import time.
process.env.ALLOW_EMAIL_INTAKE = 'no';

import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ID = '00000000-0000-4000-8000-000000000000';

const ROUTES = [
  ['get', '/organization/email-intake'],
  ['put', '/organization/email-intake'],
  ['delete', '/organization/email-intake'],
  ['post', '/organization/email-intake/test'],
  ['post', '/organization/email-intake/check'],
  ['post', '/organization/email-intake/enabled'],
  ['get', '/email-intake/messages'],
  ['post', `/email-intake/messages/${ID}/release`],
  ['post', `/email-intake/messages/${ID}/reject`],
  ['post', `/email-intake/messages/${ID}/retry`],
] as const;

describe('email intake switched off', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let admin: string;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a } = await createTwoOrgs(prisma));
    app = await createTestApp();
    admin = await loginAs(app, a.users[Role.ADMIN]);
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  const api = () => request(app.getHttpServer());

  it.each(ROUTES)('answers 404 to %s %s', async (method, path) => {
    await api()[method](`/api${path}`).set('Authorization', admin).expect(404);
  });

  it('reports the switch and offers nobody the email settings', async () => {
    const res = await api()
      .get('/api/auth/me')
      .set('Authorization', admin)
      .expect(200);
    const { data } = res.body as {
      data: { capabilities: string[]; features: { emailIntake: boolean } };
    };

    expect(data.features).toEqual({ emailIntake: false });
    expect(data.capabilities).not.toContain('email.manage');
    expect(data.capabilities).toContain('org.manage');
  });

  it('leaves the invoice list working', async () => {
    await api().get('/api/invoices').set('Authorization', admin).expect(200);
  });
});
