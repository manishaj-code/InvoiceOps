// Phase 14E: comparison, matching by hand, unmatch and splits from the chat, in both AWS
// modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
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

interface Candidate {
  invoiceId: string;
  canRecord: boolean;
  blocked: string | null;
  difference: string | null;
  manualOptions: { paymentId: string; amount: string }[];
}
interface Card {
  type: string;
  candidates?: Candidate[];
  split?: {
    action: string;
    invoiceIds: string[];
    lines: { amount: string }[];
  } | null;
  transaction?: { transactionId: string };
  transactions?: {
    transactionId: string;
    matched: { matchId: string }[];
  }[];
  text?: string;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const codeOf = (res: { body: unknown }) =>
  (res.body as { error?: { code: string } }).error?.code;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)('assistant reconcile with %s', (_l, mode, live) => {
  let app: INestApplication<App>;
  let a: TestOrg;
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
  const outcome = (res: { body: unknown }) =>
    dataOf<{ alreadyDone: boolean; message: string }>(res);

  const rowId = async (description: string) =>
    (
      await prisma.bankTransaction.findFirstOrThrow({
        where: { statementId, description },
      })
    ).id;

  /** A chat question; the fake model's choice is overridden by the message rules. */
  const ask = async (
    message: string,
    context: object = {},
    who = accountant,
  ) => {
    ai.replies.interpret = fakeInterpretation('show_help');
    const res = await post('chat', who, {
      message,
      context: { statementId, ...context },
    }).expect(200);
    return dataOf<{ cards: Card[] }>(res).cards;
  };
  const about = async (description: string) => ({
    selectedTransactionIds: [await rowId(description)],
  });

  async function invoice(number: string, total: string, approved = true) {
    const { id } = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        vendorId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: 'REVIEWED',
        approvalStatus: approved ? 'APPROVED' : 'PENDING',
        invoiceNumber: number,
        invoiceNumberNorm: normalizeInvoiceNumber(number),
        invoiceDate: new Date('2026-03-01T00:00:00Z'),
        currency: 'USD',
        totalAmount: total,
      },
    });
    return id;
  }
  const statusOf = async (id: string) =>
    (await prisma.invoice.findUniqueOrThrow({ where: { id } })).paymentStatus;
  const payments = () =>
    prisma.payment.count({ where: { organizationId: a.id } });
  const audits = (action: string) =>
    prisma.auditLog.count({ where: { organizationId: a.id, action } });

  let single: string;
  let first: string;
  let second: string;
  let unapproved: string;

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
    accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approver = await loginAs(app, a.users[Role.APPROVER]);
    outsider = await loginAs(app, orgs.b.users[Role.ADMIN]);
    vendorId = (await makeVendor(prisma, a.id, 'Acme')).id;
    statementId = (
      await api.imported(
        csv(
          '2026-03-05,Wire part,,200.00,,USD',
          '2026-03-05,Wire split,,500.00,,USD',
          '2026-03-05,Wire over,,150.00,,USD',
        ),
      )
    ).id;
    single = await invoice('RA-1', '350.00');
    first = await invoice('RA-2', '300.00');
    second = await invoice('RA-3', '250.00');
    unapproved = await invoice('RA-4', '150.00', false);
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('compares a row with a named invoice and writes nothing', async () => {
    const before = await payments();
    const cards = await ask(
      'Reconcile this transaction with RA-1',
      await about('Wire part'),
    );

    const card = cards.find((c) => c.type === 'comparison')!;
    expect(card.candidates).toMatchObject([
      { invoiceId: single, canRecord: true, difference: '-150.00' },
    ]);
    expect(await payments()).toBe(before);
    expect(await audits('match.confirmed')).toBe(0);
  });

  it('refuses an unapproved invoice, on the card and on the route', async () => {
    const cards = await ask(
      'Reconcile this transaction with RA-4',
      await about('Wire over'),
    );
    expect(cards[0].candidates?.[0]).toMatchObject({ canRecord: false });
    expect(cards[0].candidates?.[0].blocked).toContain('not approved');

    const res = await propose({
      action: 'record_payment',
      transactionId: await rowId('Wire over'),
      invoiceId: unapproved,
    }).expect(422);
    expect(codeOf(res)).toBe('INVOICE_NOT_PAYABLE');
  });

  it('records a part payment and reports the new invoice state', async () => {
    const token = await tokenFor({
      action: 'record_payment',
      transactionId: await rowId('Wire part'),
      invoiceId: single,
    });

    const done = outcome(await confirm(token).expect(200));

    expect(done.message).toContain('RA-1 is partly paid, 150.00 USD');
    expect(await statusOf(single)).toBe('PARTIALLY_PAID');
  });

  it('unmatches with a reason, once, leaving the invoice as paid', async () => {
    const cards = await ask(
      'Unmatch this transaction',
      await about('Wire part'),
    );
    const row = cards.find((c) => c.type === 'transactions')!.transactions![0];
    const body = {
      action: 'unmatch',
      transactionId: row.transactionId,
      matchId: row.matched[0].matchId,
    };
    const token = await tokenFor(body);
    expect(codeOf(await confirm(token).expect(400))).toBe('VALIDATION_FAILED');

    expect(
      outcome(await confirm(token, 'Wrong row').expect(200)),
    ).toMatchObject({ alreadyDone: false });
    expect(
      outcome(await confirm(token, 'Wrong row').expect(200)),
    ).toMatchObject({ alreadyDone: true });
    expect(await audits('match.reversed')).toBe(1);
    expect(await statusOf(single)).toBe('PARTIALLY_PAID');
  });

  it('matches the recorded payment by hand once, with no new payment', async () => {
    const context = await about('Wire part');
    const [card] = await ask('Reconcile this payment with RA-1', context);
    const [candidate] = card.candidates!;
    // The payment of this amount exists, so no second one is offered.
    expect(candidate.canRecord).toBe(false);
    const before = await payments();
    const token = await tokenFor({
      action: 'manual_match',
      transactionId: context.selectedTransactionIds[0],
      invoiceId: single,
      paymentId: candidate.manualOptions[0].paymentId,
    });
    const confirmed = await audits('match.confirmed');

    const both = await Promise.all([confirm(token), confirm(token)]);

    expect(both.map((res) => res.status)).toEqual([200, 200]);
    expect(await audits('match.confirmed')).toBe(confirmed + 1);
    expect(await payments()).toBe(before);
  });

  it('splits one bank row across two invoices', async () => {
    const context = await about('Wire split');
    const [card] = await ask(
      'Split this payment between RA-2 and RA-3',
      context,
    );
    expect(card.split).toMatchObject({
      action: 'record_payment',
      invoiceIds: [first, second],
      lines: [{ amount: '300.00' }, { amount: '200.00' }],
    });
    const before = await payments();
    const token = await tokenFor({
      action: 'record_payment',
      transactionId: context.selectedTransactionIds[0],
      invoiceIds: card.split!.invoiceIds,
    });

    const done = outcome(await confirm(token).expect(200));
    await confirm(token).expect(200);

    expect(await payments()).toBe(before + 1);
    expect(done.message).toContain('RA-2 is paid');
    expect(await statusOf(second)).toBe('PARTIALLY_PAID');
  });

  it('warns about an overpayment and leaves the surplus unallocated', async () => {
    const small = await invoice('RA-5', '100.00');
    const shown = dataOf<{ warnings: string[]; token: string }>(
      await propose({
        action: 'record_payment',
        transactionId: await rowId('Wire over'),
        invoiceId: small,
      }).expect(200),
    );
    expect(shown.warnings[0]).toContain('50.00 USD more than what is owed');

    await confirm(shown.token).expect(200);

    const applied = await prisma.paymentAllocation.findMany({
      where: { invoiceId: small },
    });
    expect(applied.map((row) => row.amount.toFixed(2))).toEqual(['100.00']);
    expect(applied[0].isOverpaymentCredit).toBe(false);
  });

  it('keeps approvers and other organizations out', async () => {
    const context = await about('Wire split');
    // The chat itself needs invoice.upload, which an approver does not have.
    await post('chat', approver, {
      message: 'Reconcile this with RA-2',
      context,
    }).expect(403);

    await post('chat', outsider, {
      message: 'Reconcile this transaction',
      context,
    }).expect(404);
    await propose(
      {
        action: 'unmatch',
        transactionId: context.selectedTransactionIds[0],
        matchId: context.selectedTransactionIds[0],
      },
      approver,
    ).expect(403);
  });
});
