// Mailbox settings, the connection test and the intake switch. The mail server is a fake.
import './helpers/email-env';
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { decryptSecret } from '../src/email-intake/secret-box';
import { createTestApp } from './helpers/app';
import { FakeMail } from './helpers/fake-mail';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const PASSWORD = 'mail-app-password-123';
const BASE = '/api/organization/email-intake';
const KEY = Buffer.alloc(32, 7);

const settings = {
  host: 'imap.example.com',
  port: 993,
  security: 'TLS',
  emailAddress: 'invoices@example.com',
  password: PASSWORD,
  folder: 'INBOX',
  intervalMinutes: 15,
  allowedSenders: ['Billing@Vendor.com', '@supplier.co.in'],
};

interface View {
  status: string;
  enabled: boolean;
  tested: boolean;
  lastError: string | null;
  lastSuccessAt: string | null;
  settings: { allowedSenders: string[]; hasPassword: boolean } | null;
}

describe('email intake settings', () => {
  const mail = new FakeMail();
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let adminA: string;
  let adminB: string;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ mailProvider: mail });
    adminA = await loginAs(app, a.users[Role.ADMIN]);
    adminB = await loginAs(app, b.users[Role.ADMIN]);
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.emailMailbox.deleteMany();
    mail.calls = [];
    mail.failure = null;
    mail.during = null;
    mail.state = { uidValidity: 111n, uidNext: 42n };
  });

  const api = () => request(app.getHttpServer());
  const view = (res: { body: unknown }) => (res.body as { data: View }).data;
  const save = (body: object, token = adminA) =>
    api().put(BASE).set('Authorization', token).send(body);
  const read = async (token = adminA) =>
    view(await api().get(BASE).set('Authorization', token).expect(200));
  const test = (token = adminA) =>
    api().post(`${BASE}/test`).set('Authorization', token);
  const toggle = (enabled: boolean, token = adminA) =>
    api().post(`${BASE}/enabled`).set('Authorization', token).send({ enabled });
  const row = (org = a) =>
    prisma.emailMailbox.findUniqueOrThrow({
      where: { organizationId: org.id },
    });
  /** The audit log is append-only, so each test reads its own mailbox's rows. */
  const actions = async (mailboxId?: string) =>
    (
      await prisma.auditLog.findMany({
        where: {
          organizationId: a.id,
          entityId: mailboxId ?? (await row()).id,
        },
        orderBy: { createdAt: 'asc' },
      })
    ).map((entry) => entry.action);
  async function turnedOn() {
    await save(settings).expect(200);
    await test().expect(200);
    await toggle(true).expect(200);
  }

  it('is not set up until saved and tested, and contacts nothing', async () => {
    expect(await read()).toMatchObject({
      status: 'NOT_SET_UP',
      enabled: false,
      settings: null,
    });
    await test().expect(409);
    await toggle(true).expect(409);

    const saved = view(await save(settings).expect(200));
    expect(saved).toMatchObject({ status: 'NOT_SET_UP', tested: false });
    expect(saved.settings?.allowedSenders).toEqual([
      'billing@vendor.com',
      '@supplier.co.in',
    ]);
    await toggle(true).expect(409);
    expect(mail.calls).toHaveLength(0);
  });

  it('is ready but off after a passing test, then on', async () => {
    await save(settings).expect(200);
    expect(view(await test().expect(200))).toMatchObject({
      status: 'READY_OFF',
      tested: true,
      enabled: false,
    });
    expect(mail.calls[0].password).toBe(PASSWORD);
    // A test alone records no checkpoint, so nothing can be imported.
    expect((await row()).lastUid).toBeNull();

    expect(view(await toggle(true).expect(200)).status).toBe('ON');
    const stored = await row();
    expect(stored.lastUid).toBe(41n);
    expect(stored.uidValidity).toBe(111n);
    expect(stored.enabledAt).not.toBeNull();
  });

  it('keeps the switch off and shows the reason when the test fails', async () => {
    await save(settings).expect(200);
    mail.failure = 'The mail server refused the sign-in';
    expect(view(await test().expect(200))).toMatchObject({
      status: 'ERROR',
      tested: false,
      lastError: 'The mail server refused the sign-in',
    });
    await toggle(true).expect(409);

    mail.failure = null;
    expect(view(await test().expect(200))).toMatchObject({
      status: 'READY_OFF',
      lastError: null,
    });
  });

  it('keeps the configuration when a later connection fails, and recovers', async () => {
    await turnedOn();
    mail.failure = 'The mail server did not answer in time';
    expect(view(await test().expect(200))).toMatchObject({
      status: 'ERROR',
      enabled: true,
      tested: true,
      settings: { hasPassword: true },
    });
    mail.failure = null;
    expect(view(await test().expect(200)).status).toBe('ON');
    // Recovery resumes from the checkpoint; it is not moved forward.
    expect((await row()).lastUid).toBe(41n);
  });

  it('does not turn on when the server cannot be reached at that moment', async () => {
    await save(settings).expect(200);
    await test().expect(200);
    mail.failure = 'The mail server could not be reached on that port';
    await toggle(true).expect(409);
    expect(await read()).toMatchObject({ status: 'ERROR', enabled: false });
  });

  it('skips what arrived while off, by moving the checkpoint on enable', async () => {
    await turnedOn();
    // Turning on again while on must not skip waiting mail.
    mail.state = { uidValidity: 111n, uidNext: 50n };
    await toggle(true).expect(200);
    expect((await row()).lastUid).toBe(41n);

    expect(view(await toggle(false).expect(200)).status).toBe('READY_OFF');
    mail.state = { uidValidity: 111n, uidNext: 90n };
    await toggle(true).expect(200);
    expect((await row()).lastUid).toBe(89n);
    expect(await actions()).toEqual([
      'email.settings_saved',
      'email.connection_tested',
      'email.intake_enabled',
      'email.intake_disabled',
      'email.intake_enabled',
    ]);
  });

  it('turns off without contacting the server', async () => {
    await turnedOn();
    mail.calls = [];
    await toggle(false).expect(200);
    await toggle(false).expect(200);
    expect(mail.calls).toHaveLength(0);
    expect((await row()).enabledAt).toBeNull();
  });

  it.each([
    ['host', { host: 'imap.other.com', password: PASSWORD }],
    ['port', { port: 143, security: 'STARTTLS', password: PASSWORD }],
    ['address', { emailAddress: 'ap@example.com', password: PASSWORD }],
    ['password', { password: 'another-password' }],
    ['folder', { folder: 'Invoices', password: undefined }],
  ])('needs a new test after the %s changes', async (_name, change) => {
    await turnedOn();
    const after = view(await save({ ...settings, ...change }).expect(200));
    expect(after).toMatchObject({
      status: 'NOT_SET_UP',
      enabled: false,
      tested: false,
      lastSuccessAt: null,
    });
    expect((await row()).lastUid).toBeNull();
    await toggle(true).expect(409);
  });

  it('stays on when only the interval or senders change', async () => {
    await turnedOn();
    const after = view(
      await save({
        ...settings,
        password: undefined,
        intervalMinutes: 60,
        allowedSenders: [],
      }).expect(200),
    );
    expect(after).toMatchObject({ status: 'ON', enabled: true });
  });

  it('wants the password again before using a new server', async () => {
    await turnedOn();
    await save({
      ...settings,
      host: 'imap.attacker.example',
      password: undefined,
    }).expect(400);
    expect((await row()).host).toBe(settings.host);
  });

  it('ignores a test result for settings that changed during the test', async () => {
    await save(settings).expect(200);
    mail.during = async () => {
      mail.during = null;
      await save({ ...settings, password: 'changed-meanwhile' }).expect(200);
    };
    await test().expect(409);
    expect(await read()).toMatchObject({ tested: false });
  });

  it.each([
    ['a port that is not IMAP', { port: 25 }],
    ['a URL as host', { host: 'https://imap.example.com/x' }],
    ['a bad sender', { allowedSenders: ['not an address'] }],
    ['too short an interval', { intervalMinutes: 1 }],
    ['an unknown field', { enabled: true }],
  ])('refuses %s', async (_name, change) => {
    const res = await save({ ...settings, ...change }).expect(400);
    expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
  });

  it('never returns, audits or stores the password in clear', async () => {
    const bodies: unknown[] = [];
    bodies.push((await save(settings).expect(200)).body);
    bodies.push((await test().expect(200)).body);
    bodies.push((await toggle(true).expect(200)).body);
    bodies.push((await api().get(BASE).set('Authorization', adminA)).body);
    const stored = await row();
    const audit = await prisma.auditLog.findMany({
      where: { organizationId: a.id, entityId: stored.id },
    });
    expect(audit).toHaveLength(3);

    const exposed = JSON.stringify([bodies, audit]);
    expect(exposed).not.toContain(PASSWORD);
    expect(exposed).not.toContain(stored.passwordEncrypted);
    expect(stored.passwordEncrypted).not.toContain(PASSWORD);
    expect(decryptSecret(stored.passwordEncrypted, KEY, a.id)).toBe(PASSWORD);
    expect(() => decryptSecret(stored.passwordEncrypted, KEY, b.id)).toThrow();
    expect(audit.every((entry) => entry.actorId === a.users.ADMIN.id)).toBe(
      true,
    );
  });

  it('refuses every role but Admin', async () => {
    for (const role of [Role.ACCOUNTANT, Role.APPROVER]) {
      const token = await loginAs(app, a.users[role]);
      await api().get(BASE).set('Authorization', token).expect(403);
      await save(settings, token).expect(403);
      await test(token).expect(403);
      await toggle(true, token).expect(403);
      await api().delete(BASE).set('Authorization', token).expect(403);
    }
    expect(await prisma.emailMailbox.count()).toBe(0);
  });

  it('keeps each organisation to its own mailbox', async () => {
    await turnedOn();
    expect(await read(adminB)).toMatchObject({
      status: 'NOT_SET_UP',
      settings: null,
    });
    await test(adminB).expect(409);
    await toggle(false, adminB).expect(200);
    await api().delete(BASE).set('Authorization', adminB).expect(200);
    expect((await row()).enabled).toBe(true);

    await save({ ...settings, emailAddress: 'b@example.com' }, adminB).expect(
      200,
    );
    expect((await row()).emailAddress).toBe(settings.emailAddress);
    expect((await row(b)).enabled).toBe(false);
  });

  it('removes the settings and password on disconnect', async () => {
    await turnedOn();
    const { id } = await row();
    expect(
      view(await api().delete(BASE).set('Authorization', adminA).expect(200)),
    ).toMatchObject({ status: 'NOT_SET_UP', settings: null });
    await api().delete(BASE).set('Authorization', adminA).expect(200);
    expect(await prisma.emailMailbox.count()).toBe(0);
    expect(
      (await actions(id)).filter((x) => x === 'email.disconnected'),
    ).toEqual(['email.disconnected']);
  });
});
