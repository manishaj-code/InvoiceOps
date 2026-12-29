// Phase 13C: the statement cards of the chat and the confirmed matching and payment actions,
// in both AWS modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeInvoiceNumber } from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { FakeAiService, fakeInterpretation } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { makeVendor } from './helpers/payables';
import { csv, reconciliationApi } from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();

interface Row {
  transactionId: string;
  description: string;
  suggestions: { matchId: string; paymentId: string; canConfirm: boolean }[];
  invoiceOptions: { invoiceId: string; apply: string }[];
  allocateOptions: { paymentId: string; invoiceId: string; amount: string }[];
  manualReason: string | null;
}
interface Card {
  type: string;
  [key: string]: unknown;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const codeOf = (res: { body: unknown }) =>
  (res.body as { error?: { code: string } }).error?.code;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)('assistant reconciliation with %s', (_l, mode, live) => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let admin: string;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;
  let statementId: string;
  let previous: string | undefined;

  const api = reconciliationApi(
    () => app,
    () => accountant,
  );
  const post = (path: string, token: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api/assistant/${path}`)
      .set('Authorization', token)
      .send(body);
  const propose = (body: object, who = accountant) =>
    post('actions/propose', who, { statementId, ...body });
  const confirm = (token: string, reason?: string, who = accountant) =>
    post('actions/confirm', who, { token, reason });
  const tokenFor = async (body: object) =>
    dataOf<{ token: string }>(await propose(body).expect(200)).token;
  const done = (res: { body: unknown }) =>
    dataOf<{ alreadyDone: boolean }>(res).alreadyDone;

  const cards = async () => {
    ai.replies.interpret = fakeInterpretation('show_reconciliation');
    const res = await post('chat', accountant, {
      message: 'Show my bank statement',
      context: { statementId },
    }).expect(200);
    return dataOf<{ cards: Card[] }>(res).cards;
  };
  const rowFor = async (text: string): Promise<Row> => {
    const list = (await cards()).find((c) => c.type === 'transactions');
    const found = (list!.transactions as Row[]).find((r) =>
      r.description.includes(text),
    );
    if (!found) throw new Error(`no bank row ${text}`);
    return found;
  };

  const payment = async (amount: string, reference: string) => {
    const res = await api
      .send('/payments')
      .send({
        vendorId,
        paymentDate: '2026-03-04',
        amount,
        currency: 'USD',
        reference,
      })
      .expect(201);
    return dataOf<{ id: string }>(res).id;
  };

  async function approvedInvoice(number: string, total: string) {
    const { id } = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        vendorId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'REVIEWED',
        approvalStatus: 'APPROVED',
        invoiceNumber: number,
        invoiceNumberNorm: normalizeInvoiceNumber(number),
        invoiceDate: new Date('2026-03-01T00:00:00Z'),
        currency: 'USD',
        totalAmount: total,
      },
    });
    return id;
  }
  const invoiceState = (id: string) =>
    prisma.invoice.findUniqueOrThrow({
      where: { id },
      select: { paymentStatus: true },
    });
  const payments = () =>
    prisma.payment.count({ where: { organizationId: a.id } });
  const audits = (action: string) =>
    prisma.auditLog.count({ where: { organizationId: a.id, action } });

  beforeAll(async () => {
    previous = process.env.AWS_LIVE;
    process.env.AWS_LIVE = live;
    await ai.start();
    await truncateAll(prisma);
    const orgs = await createTwoOrgs(prisma);
    a = orgs.a;
    ai.reset();
    ai.replies.health = { status: 200, body: { mode } };
    app = await createTestApp({ storage: new MemoryStorage() });
    admin = await loginAs(app, a.users[Role.ADMIN]);
    accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approver = await loginAs(app, a.users[Role.APPROVER]);
    outsider = await loginAs(app, orgs.b.users[Role.ADMIN]);
    vendorId = (await makeVendor(prisma, a.id, 'Acme')).id;
    statementId = (
      await api.imported(
        csv(
          '2026-03-05,Wire exact,PAYREF001,350.00,,USD',
          '2026-03-05,Acme invoice RC-200,,500.00,,USD',
          '2026-03-05,Wire bulk,PAYREF003,900.00,,USD',
          '2026-03-05,Mystery fee,,77.77,,USD',
          '2026-03-05,Customer refund,,,10.00,USD',
          '2026-03-05,Wire doubtful,PAYREF006,610.00,,USD',
        ),
      )
    ).id;
    await payment('350.00', 'PAYREF001');
    await payment('900.00', 'PAYREF003');
    await payment('610.00', 'PAYREF006');
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('finds matches only after confirmation, and a repeat is refused as stale', async () => {
    const token = await tokenFor({ action: 'run_matching' });
    expect(await prisma.reconciliationMatch.count()).toBe(0);

    await confirm(token).expect(200);
    const suggested = await prisma.reconciliationMatch.count();
    expect(suggested).toBeGreaterThanOrEqual(3);
    expect(codeOf(await confirm(token).expect(409))).toBe('CONFLICT');
    expect(await prisma.reconciliationMatch.count()).toBe(suggested);
  });

  it('confirms a match to an existing payment once, creating no payment', async () => {
    const row = await rowFor('Wire exact');
    const before = await payments();
    const token = await tokenFor({
      action: 'confirm_match',
      transactionId: row.transactionId,
      matchId: row.suggestions[0].matchId,
    });

    const both = await Promise.all([confirm(token), confirm(token)]);
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    // Which of the two reports "already done" depends on timing; the effect happens once.
    expect(done(await confirm(token).expect(200))).toBe(true);
    expect(await payments()).toBe(before);
    expect(await audits('match.confirmed')).toBe(1);
  });

  it('confirms all exact matches that were shown, once', async () => {
    await payment('42.00', 'PAYREF007');
    await payment('43.00', 'PAYREF008');
    const extra = (
      await api.imported(
        csv(
          '2026-03-05,Wire seven,PAYREF007,42.00,,USD',
          '2026-03-05,Wire eight,PAYREF008,43.00,,USD',
        ),
      )
    ).id;
    const on = { statementId: extra };
    await confirm(await tokenFor({ ...on, action: 'run_matching' })).expect(
      200,
    );
    const before = await audits('match.confirmed');
    const shown = dataOf<{ title: string; token: string }>(
      await propose({ ...on, action: 'confirm_exact' }).expect(200),
    );
    expect(shown.title).toBe('Confirm all exact matches (2)');
    expect(await audits('match.confirmed')).toBe(before);

    const both = await Promise.all([
      confirm(shown.token),
      confirm(shown.token),
    ]);
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    const again = dataOf<{ alreadyDone: boolean; message: string }>(
      await confirm(shown.token).expect(200),
    );
    expect(again.alreadyDone).toBe(true);
    expect(again.message).toContain('2 exact matches');
    expect(await audits('match.confirmed')).toBe(before + 2);
    // One trail row per confirmation, however many times it arrives.
    const trail = await prisma.auditLog.findMany({
      where: { action: 'assistant.action', entityId: extra },
    });
    expect(
      trail.map((row) => (row.after as { action: string }).action).sort(),
    ).toEqual(['confirm_exact', 'run_matching']);
    expect(
      codeOf(await propose({ ...on, action: 'confirm_exact' }).expect(409)),
    ).toBe('CONFLICT');
  });

  it('rejects a suggestion only with a reason, once', async () => {
    const row = await rowFor('Wire doubtful');
    const token = await tokenFor({
      action: 'reject_match',
      transactionId: row.transactionId,
      matchId: row.suggestions[0].matchId,
    });
    expect(codeOf(await confirm(token).expect(400))).toBe('VALIDATION_FAILED');

    expect(done(await confirm(token, 'Another vendor').expect(200))).toBe(
      false,
    );
    expect(done(await confirm(token, 'Another vendor').expect(200))).toBe(true);
    expect(await audits('match.rejected')).toBe(1);
  });

  it('records one payment from a bank row for an approved invoice', async () => {
    const invoiceId = await approvedInvoice('RC-200', '500.00');
    const row = await rowFor('RC-200');
    expect(row.invoiceOptions).toMatchObject([{ invoiceId, apply: '500.00' }]);
    const before = await payments();
    const body = {
      action: 'record_payment',
      transactionId: row.transactionId,
      invoiceId,
    };
    const token = await tokenFor(body);
    const second = await tokenFor(body);
    expect(await payments()).toBe(before);

    const both = await Promise.all([confirm(token), confirm(token)]);
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    // A different confirmation of the same thing finds the row already settled.
    expect(codeOf(await confirm(second).expect(409))).toBe('CONFLICT');
    expect(await payments()).toBe(before + 1);
    expect(await invoiceState(invoiceId)).toEqual({ paymentStatus: 'PAID' });
    // The refused confirmation left no trail; the two equal ones left one row.
    const trail = await prisma.auditLog.findMany({
      where: { organizationId: a.id, action: 'assistant.action' },
    });
    expect(
      trail.filter(
        (entry) =>
          (entry.after as { invoiceId?: string }).invoiceId === invoiceId,
      ),
    ).toHaveLength(1);
  });

  it('allocates unallocated money of a matched payment once', async () => {
    let row = await rowFor('Wire bulk');
    await confirm(
      await tokenFor({
        action: 'confirm_match',
        transactionId: row.transactionId,
        matchId: row.suggestions[0].matchId,
      }),
    ).expect(200);
    const invoiceId = await approvedInvoice('RC-300', '200.00');
    row = await rowFor('Wire bulk');
    const option = row.allocateOptions.find((o) => o.invoiceId === invoiceId)!;
    expect(option.amount).toBe('200.00');
    const before = await payments();
    const token = await tokenFor({
      action: 'allocate',
      transactionId: row.transactionId,
      paymentId: option.paymentId,
      invoiceId,
    });

    expect(done(await confirm(token).expect(200))).toBe(false);
    expect(done(await confirm(token).expect(200))).toBe(true);
    expect(await payments()).toBe(before);
    expect(await prisma.paymentAllocation.count({ where: { invoiceId } })).toBe(
      1,
    );
    expect(await invoiceState(invoiceId)).toEqual({ paymentStatus: 'PAID' });
  });

  it('refuses a confirmation when what it showed has changed', async () => {
    const invoiceId = await approvedInvoice('RC-400', '77.77');
    await prisma.bankTransaction.updateMany({
      where: { statementId, description: 'Mystery fee' },
      data: { description: 'Acme RC-400' },
    });
    const row = await rowFor('RC-400');
    const token = await tokenFor({
      action: 'record_payment',
      transactionId: row.transactionId,
      invoiceId,
    });
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { totalAmount: '60.00' },
    });
    const before = await payments();

    expect(codeOf(await confirm(token).expect(409))).toBe('CONFLICT');
    expect(await payments()).toBe(before);
  });

  it('keeps approvers and other organizations out', async () => {
    const run = { action: 'run_matching' };
    await propose(run, approver).expect(403);
    await propose(run, outsider).expect(404);
    const token = await tokenFor(run);
    await confirm(token, undefined, outsider).expect(403);
    await confirm(token, undefined, admin).expect(403);
  });

  it('explains the rows a person has to handle', async () => {
    const [summary] = await cards();
    expect(summary).toMatchObject({
      type: 'statement',
      transactions: 6,
      credits: 1,
    });
    expect((await rowFor('refund')).manualReason).toContain('Money received');
  });
});
