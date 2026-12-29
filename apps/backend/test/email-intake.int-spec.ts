// The intake engine: checks, held and failed emails, and the decisions on them. The mail
// server and storage are in memory.
import './helpers/email-env';
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { IntakeScheduler } from '../src/email-intake/intake/intake.scheduler';
import { createTestApp } from './helpers/app';
import { FakeMail } from './helpers/fake-mail';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const storage = new MemoryStorage();
const PASSWORD = 'mail-app-password-123';
const BASE = '/api/organization/email-intake';
const MESSAGES = '/api/email-intake/messages';

interface Message {
  id: string;
  sender: string;
  status: string;
  reason: string | null;
  attachments: {
    status: string;
    reason: string | null;
    invoiceId: string | null;
  }[];
}

const settings = {
  host: 'imap.example.com',
  port: 993,
  security: 'TLS',
  emailAddress: 'invoices@example.com',
  password: PASSWORD,
  folder: 'INBOX',
  intervalMinutes: 15,
  allowedSenders: ['@vendor.com'],
};

const pdf = (text: string) => Buffer.from(`%PDF-1.7\n${text}`);
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

describe('email intake engine', () => {
  const mail = new FakeMail();
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let adminA: string;
  let adminB: string;
  let accountantA: string;
  let approverA: string;

  const http = () => request(app.getHttpServer());
  const post = (path: string, token: string, body?: object) =>
    http().post(path).set('Authorization', token).send(body);
  const get = (path: string, token: string) =>
    http().get(path).set('Authorization', token);

  const connect = async (token: string) => {
    await http()
      .put(BASE)
      .set('Authorization', token)
      .send(settings)
      .expect(200);
    await post(`${BASE}/test`, token).expect(200);
    await post(`${BASE}/enabled`, token, { enabled: true }).expect(200);
  };
  const check = async (token = adminA) =>
    dataOf<{ status: string; result: Record<string, number> }>(
      await post(`${BASE}/check`, token).expect(200),
    );
  const messages = async (token = adminA) =>
    dataOf<Message[]>(await get(MESSAGES, token).expect(200));
  const only = async () => {
    const all = await messages();
    expect(all).toHaveLength(1);
    return all[0];
  };
  const act = (id: string, verb: string, token = accountantA) =>
    post(`${MESSAGES}/${id}/${verb}`, token);
  const invoices = (organizationId = a.id) =>
    prisma.invoice.findMany({
      where: { organizationId },
      include: { document: true },
    });
  const actions = async (entityId: string) =>
    (
      await prisma.auditLog.findMany({
        where: { entityId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((entry) => entry.action);

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage, mailProvider: mail });
    adminA = await loginAs(app, a.users[Role.ADMIN]);
    adminB = await loginAs(app, b.users[Role.ADMIN]);
    accountantA = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approverA = await loginAs(app, a.users[Role.APPROVER]);
  });

  afterAll(async () => {
    await app.close();
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await prisma.emailAttachment.deleteMany();
    await prisma.emailMessage.deleteMany();
    await prisma.emailMailbox.deleteMany();
    await prisma.duplicateDetection.deleteMany();
    await prisma.processingJob.deleteMany();
    await prisma.invoiceDocument.deleteMany();
    await prisma.invoice.deleteMany();
    storage.objects.clear();
    mail.reset();
    await connect(adminA);
  });

  it('imports an attachment from an allowed sender as a system upload', async () => {
    mail.deliver({
      files: [
        { fileName: 'inv.pdf', content: pdf('one') },
        { fileName: 'logo.png', content: Buffer.alloc(100), inline: true },
      ],
    });

    expect((await check()).result).toMatchObject({ imported: 1 });

    const [invoice] = await invoices();
    expect(invoice.source).toBe('EMAIL');
    expect(invoice.processingStatus).toBe('QUEUED');
    const message = await only();
    expect(message.status).toBe('IMPORTED');
    expect(message.attachments.map((f) => f.status)).toEqual([
      'IMPORTED',
      'IGNORED',
    ]);
    const upload = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'invoice.upload', entityId: invoice.id },
    });
    expect(upload.actorId).toBeNull();
    expect(await actions(message.id)).toEqual(['email.message_imported']);
    // Only the invoice's own copy remains.
    expect([...storage.objects.keys()]).toEqual([invoice.document?.storageKey]);

    const detail = dataOf<{ source: string; email: { sender: string } }>(
      await get(`/api/invoices/${invoice.id}`, accountantA).expect(200),
    );
    expect(detail).toMatchObject({
      source: 'EMAIL',
      email: { sender: 'billing@vendor.com', subject: 'Invoice' },
    });
  });

  it('never imports mail from before it was turned on, or the same email twice', async () => {
    await post(`${BASE}/enabled`, adminA, { enabled: false }).expect(200);
    mail.deliver({ files: [{ fileName: 'old.pdf', content: pdf('old') }] });
    await post(`${BASE}/enabled`, adminA, { enabled: true }).expect(200);
    const email = {
      messageId: '<same@vendor.com>',
      files: [{ fileName: 'inv.pdf', content: pdf('new') }],
    };
    mail.deliver(email);
    mail.deliver(email);

    await check();
    await check();

    expect(await invoices()).toHaveLength(1);
    expect(await messages()).toHaveLength(1);
    const mailbox = await prisma.emailMailbox.findFirstOrThrow();
    expect(mailbox.lastUid).toBe(mail.state.uidNext - 1n);
    expect(mailbox.lockedBy).toBeNull();
  });

  it('starts again at the newest message when the folder is renumbered', async () => {
    mail.deliver({ files: [{ fileName: 'inv.pdf', content: pdf('x') }] });
    mail.state = { ...mail.state, uidValidity: 222n };
    await check();
    expect(await messages()).toHaveLength(0);
    const mailbox = await prisma.emailMailbox.findFirstOrThrow();
    expect(mailbox.uidValidity).toBe(222n);
  });

  it('holds an unknown sender until a person releases it, even while off', async () => {
    mail.deliver({
      sender: 'who@unknown.com',
      files: [{ fileName: 'inv.pdf', content: pdf('held') }],
    });
    mail.deliver({
      dmarcFailed: true,
      files: [{ fileName: 'spoof.pdf', content: pdf('spoof') }],
    });
    expect((await check()).result).toMatchObject({ held: 2, imported: 0 });
    expect(await invoices()).toHaveLength(0);
    await post(`${BASE}/enabled`, adminA, { enabled: false }).expect(200);
    mail.failure = 'offline';
    const held = (await messages()).find((m) => m.sender === 'who@unknown.com');
    const id = held!.id;

    await act(id, 'release', approverA).expect(403);
    const released = dataOf<Message>(await act(id, 'release').expect(200));
    await act(id, 'release').expect(200);
    await act(id, 'reject').expect(409);

    expect(released.status).toBe('IMPORTED');
    expect(await invoices()).toHaveLength(1);
    expect(await actions(id)).toEqual([
      'email.message_held',
      'email.message_released',
      'email.message_imported',
    ]);
  });

  it('imports nothing from a rejected email', async () => {
    mail.deliver({
      sender: 'who@unknown.com',
      files: [{ fileName: 'inv.pdf', content: pdf('no') }],
    });
    await check();
    const { id } = await only();

    const rejected = dataOf<Message>(await act(id, 'reject').expect(200));
    await act(id, 'release').expect(409);

    expect(rejected.status).toBe('REJECTED');
    expect(await invoices()).toHaveLength(0);
    expect(await actions(id)).toContain('email.message_rejected');
  });

  it('records an email with nothing usable as ignored', async () => {
    mail.deliver({ files: [] });
    mail.deliver({
      files: [{ fileName: 'fake.pdf', content: Buffer.from('not a pdf') }],
    });
    expect((await check()).result).toMatchObject({ ignored: 2 });
    const reasons = (await messages()).map((m) => m.reason).sort();
    expect(reasons).toEqual([
      'No invoice file attached',
      'The file content does not match its extension',
    ]);
  });

  it('flags an emailed copy of an uploaded file as a duplicate', async () => {
    await http()
      .post('/api/invoices/upload')
      .set('Authorization', accountantA)
      .attach('files[]', pdf('twin'), 'twin.pdf')
      .expect(200);
    mail.deliver({ files: [{ fileName: 'twin.pdf', content: pdf('twin') }] });

    await check();

    expect(await invoices()).toHaveLength(2);
    expect(await prisma.duplicateDetection.count()).toBe(1);
  });

  it('retries a failing download, then fails it until a person retries', async () => {
    mail.deliver({ files: [{ fileName: 'inv.pdf', content: pdf('later') }] });
    mail.downloadFailure = 'The mail server did not answer in time';
    const due = () =>
      prisma.emailMessage.updateMany({ data: { nextRetryAt: new Date(0) } });

    expect((await check()).result).toMatchObject({ pending: 1 });
    await due();
    await check();
    await due();
    expect((await check()).result).toMatchObject({ failed: 1 });
    const failed = await only();
    expect(failed).toMatchObject({
      status: 'FAILED',
      reason: 'The mail server did not answer in time',
    });

    // The file was never downloaded, so a retry needs the mailbox.
    await post(`${BASE}/enabled`, adminA, { enabled: false }).expect(200);
    await act(failed.id, 'retry').expect(409);
    await post(`${BASE}/enabled`, adminA, { enabled: true }).expect(200);
    mail.downloadFailure = null;
    mail.failure = 'The mail server refused the sign-in';
    const refused = dataOf<Message>(await act(failed.id, 'retry').expect(200));
    expect(refused).toMatchObject({ status: 'FAILED', reason: mail.failure });
    mail.failure = null;
    const retried = dataOf<Message>(await act(failed.id, 'retry').expect(200));

    expect(retried.status).toBe('IMPORTED');
    expect(await invoices()).toHaveLength(1);
    expect(await actions(failed.id)).toEqual([
      'email.message_failed',
      'email.message_retried',
      'email.message_failed',
      'email.message_retried',
      'email.message_imported',
    ]);
  });

  it('resumes an import that was interrupted, without downloading or importing twice', async () => {
    mail.deliver({ files: [{ fileName: 'inv.pdf', content: pdf('crash') }] });
    await check();
    // As if the process stopped after the invoice but before the outcome was written.
    await prisma.emailMessage.updateMany({
      data: { status: 'PENDING', nextRetryAt: new Date(0) },
    });
    mail.downloads = 0;

    await check();

    expect(mail.downloads).toBe(0);
    expect(await invoices()).toHaveLength(1);
    expect((await only()).status).toBe('IMPORTED');
  });

  it('allows one check at a time', async () => {
    mail.deliver({ files: [{ fileName: 'inv.pdf', content: pdf('lock') }] });
    let second = 0;
    mail.beforeDownload = async () => {
      mail.beforeDownload = null;
      second = (await post(`${BASE}/check`, adminA)).status;
    };
    await check();
    expect(second).toBe(409);
    expect(await invoices()).toHaveLength(1);
  });

  it('stops after the current email when turned off', async () => {
    mail.deliver({ files: [{ fileName: 'a.pdf', content: pdf('a') }] });
    mail.deliver({ files: [{ fileName: 'b.pdf', content: pdf('b') }] });
    mail.beforeDownload = async () => {
      mail.beforeDownload = null;
      await post(`${BASE}/enabled`, adminA, { enabled: false }).expect(200);
    };

    await check();

    expect(await invoices()).toHaveLength(1);
    await post(`${BASE}/check`, adminA).expect(409);
  });

  it('reports an unreachable server and audits the change once', async () => {
    mail.failure = 'The mail server could not be reached on that port';
    expect((await check()).status).toBe('ERROR');
    await check();
    expect(
      await prisma.auditLog.count({ where: { action: 'email.check_failed' } }),
    ).toBe(1);
    mail.failure = null;
    expect((await check()).status).toBe('ON');
  });

  it('checks due mailboxes on schedule, one failing organisation not stopping others', async () => {
    await connect(adminB);
    await prisma.emailMailbox.updateMany({ data: { lastCheckAt: null } });
    await prisma.emailMailbox.updateMany({
      where: { organizationId: a.id },
      data: { passwordEncrypted: 'unreadable' },
    });
    mail.deliver({ files: [{ fileName: 'inv.pdf', content: pdf('b') }] });

    await app.get(IntakeScheduler).runDue();

    expect(await invoices(a.id)).toHaveLength(0);
    expect(await invoices(b.id)).toHaveLength(1);
    mail.calls = [];
    await app.get(IntakeScheduler).runDue();
    expect(mail.calls).toHaveLength(0);
  });

  it('keeps one organisation out of another and the password out of answers', async () => {
    mail.deliver({
      sender: 'who@unknown.com',
      files: [{ fileName: 'inv.pdf', content: pdf('private') }],
    });
    await check();
    const { id } = await only();

    expect(await messages(adminB)).toHaveLength(0);
    for (const verb of ['release', 'reject', 'retry']) {
      await act(id, verb, adminB).expect(404);
    }
    await get(MESSAGES, approverA).expect(403);
    const list = await get(`${MESSAGES}?status=HELD`, adminA).expect(200);
    const audit = JSON.stringify(await prisma.auditLog.findMany());
    for (const text of [JSON.stringify(list.body), audit]) {
      expect(text).not.toContain(PASSWORD);
      expect(text).not.toContain('storageKey');
    }
  });
});
