// Phase 14C: bank transaction and payment questions against records in the database, in both
// AWS modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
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

interface Card {
  type: string;
  text: string;
  answer: string;
  question: string;
  choices: string[];
  notes: string[];
  total: number;
  page: number;
  query: Record<string, string>;
  totals: { direction: string; currency: string; amount: string }[];
  rows: {
    transactionId: string;
    reference: string;
    amount: string;
    isCredit: boolean;
    matched: { paymentNumber: string }[];
  }[];
  entries: { status: string; decidedBy: string | null; amount: string }[];
  transactions: { transactionId: string }[];
  mentions: { amount: string }[] | null;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)('assistant bank questions with %s', (_l, mode, live) => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let statementId: string;
  let invoiceId: string;
  let previous: string | undefined;
  /** Bank row ids by reference. */
  const rows: Record<string, string> = {};

  const api = reconciliationApi(
    () => app,
    () => accountant,
  );
  const post = (token: string, message: string, context?: object) =>
    request(app.getHttpServer())
      .post('/api/assistant/chat')
      .set('Authorization', token)
      .send({ message, context });

  /** The model is stubbed to understand nothing: the rules for bank rows must still apply. */
  const ask = async (message: string, context?: object): Promise<Card[]> => {
    ai.replies.interpret = fakeInterpretation(null);
    const res = await post(accountant, message, context).expect(200);
    return dataOf<{ cards: Card[] }>(res).cards;
  };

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
    const vendorId = (await makeVendor(prisma, a.id, 'Acme')).id;
    invoiceId = (
      await prisma.invoice.create({
        data: {
          organizationId: a.id,
          vendorId,
          processingStatus: 'SUCCEEDED',
          reviewStatus: 'REVIEWED',
          approvalStatus: 'APPROVED',
          invoiceNumber: 'BQ-77',
          invoiceNumberNorm: normalizeInvoiceNumber('BQ-77'),
          invoiceDate: new Date('2026-03-01T00:00:00Z'),
          currency: 'USD',
          totalAmount: '500.00',
        },
      })
    ).id;
    statementId = (
      await api.imported(
        csv(
          '2026-03-05,Wire exact,PAYREF001,350.00,,USD',
          '2026-03-06,Acme invoice BQ-77,TRX900,500.00,,USD',
          '2026-03-07,Second half,TRX900,0.10,,USD',
          '2026-03-08,Office rent,RENT03,1200.00,,INR',
          '2026-03-09,Customer refund,,,10.20,USD',
        ),
      )
    ).id;
    await api
      .send('/payments')
      .send({
        vendorId,
        paymentDate: '2026-03-04',
        amount: '350.00',
        currency: 'USD',
        reference: 'PAYREF001',
      })
      .expect(201);
    const run = await api.run(statementId);
    const exact = run.transactions.find((t) =>
      t.description.includes('Wire exact'),
    )!;
    await api
      .send(`/reconciliation/${statementId}/match`)
      .send({
        bankTransactionId: exact.id,
        paymentId: exact.matches[0].payment.id,
      })
      .expect(200);
    for (const row of await prisma.bankTransaction.findMany()) {
      rows[row.description!] = row.id;
    }
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('lists unmatched rows, never money in', async () => {
    const [card] = await ask('Which payments are unmatched?');
    expect(card.type).toBe('bank_search');
    expect(card.total).toBe(3);
    expect(card.rows.every((row) => !row.isCredit)).toBe(true);
  });

  it('totals money out per currency, apart from money in', async () => {
    const [out] = await ask('What is the total outgoing payment amount?');
    expect(out.totals).toMatchObject([
      { direction: 'outgoing', currency: 'INR', amount: '1200.00' },
      { direction: 'outgoing', currency: 'USD', amount: '850.10' },
    ]);
    const [all] = await ask('Show all bank transactions');
    expect(all.total).toBe(5);
    expect(all.totals).toContainEqual(
      expect.objectContaining({ direction: 'incoming', amount: '10.20' }),
    );
  });

  it('applies amount, currency and period filters', async () => {
    const [card] = await ask('Show transactions over $400 in March 2026');
    expect(card.rows.map((row) => row.amount)).toEqual(['500.00']);
    const [none] = await ask('Show all transactions in April 2026');
    expect(none.total).toBe(0);
  });

  it('shows the row "that payment" points at, with the confirmed payment', async () => {
    const [answer, list] = await ask('Show that payment', {
      selectedTransactionIds: [rows['Wire exact']],
    });
    expect(answer.text).toContain('It is matched.');
    expect(answer.text).toMatch(/Confirmed payment: PAY-\d+/);
    expect(list.transactions).toHaveLength(1);
    const [unmatched] = await ask('Show that payment', {
      selectedTransactionIds: [rows['Office rent']],
    });
    expect(unmatched.text).toContain('does not show that any invoice was paid');
  });

  it('asks which row when several were shown, or none', async () => {
    const [several] = await ask('Show that payment', {
      selectedTransactionIds: [rows['Wire exact'], rows['Office rent']],
    });
    expect(several.type).toBe('clarification');
    const [none] = await ask('Show that payment');
    expect(none.type).toBe('clarification');
  });

  it('finds rows with the same or a named reference', async () => {
    const [same] = await ask(
      'Find transactions with the same payment reference',
      { selectedTransactionIds: [rows['Second half']] },
    );
    expect(same.total).toBe(2);
    expect(same.notes[0]).toBe('No recorded payment carries this reference.');
    const [named] = await ask('Show transactions with reference payref001');
    expect(named.rows[0].matched).toHaveLength(1);
    expect(named.notes[0]).toContain('PAY-');
  });

  it('lists the rows that quote an invoice without calling it paid', async () => {
    const [card] = await ask('Which bank transactions match BQ-77?');
    expect(card.type).toBe('invoice_detail');
    expect(card.mentions).toMatchObject([{ amount: '500.00' }]);
    expect(card.answer).toContain('No bank transaction is matched');
    expect(card.answer).toContain('does not show it was paid');
  });

  it('shows who confirmed what', async () => {
    const [card] = await ask('Show the reconciliation history');
    expect(card.type).toBe('recon_history');
    expect(card.entries).toMatchObject([
      { status: 'CONFIRMED', amount: '350.00' },
    ]);
    expect(card.entries[0].decidedBy).toEqual(expect.any(String));
  });

  it('writes nothing and keeps other organizations and roles out', async () => {
    const audits = await prisma.auditLog.count();
    await ask('Which payments are unmatched?', { statementId });
    await ask('Show the reconciliation history');
    expect(await prisma.auditLog.count()).toBe(audits);

    ai.replies.interpret = fakeInterpretation(null);
    await post(outsider, 'Show that payment', {
      selectedTransactionIds: [rows['Wire exact']],
    }).expect(404);
    await post(outsider, 'Which bank transactions match it?', {
      selectedInvoiceIds: [invoiceId],
    }).expect(404);
    const res = await post(outsider, 'Show all bank transactions').expect(200);
    expect(dataOf<{ cards: Card[] }>(res).cards[0].total).toBe(0);
    await post(approver, 'Show all bank transactions').expect(403);
    await post(accountant, 'next page', {
      bankSearch: { state: 'deleted' },
    }).expect(400);
  });
});
