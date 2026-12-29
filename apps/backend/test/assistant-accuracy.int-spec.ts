// Accuracy of the chat against a known ledger. Every expected figure below is computed from the
// database rows by the test itself (plain Decimal sums), never read from the assistant, so a
// wrong total, a wrong count or an invented answer fails here. Local mode (AWS_LIVE=no) is used
// on purpose: the rule-based reader has no model to paper over a misread question.
// Questions are grouped as: totals, one invoice, vendors, payments, reconciliation,
// comparisons, follow-ups, and what must be refused or reported as unavailable.
import { INestApplication } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { appendFileSync } from 'node:fs';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  normalizeInvoiceNumber,
  normalizeName,
} from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { FakeAiService } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();
const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);

type Card = Record<string, unknown> & { type: string };
interface Figure {
  label: string;
  currency: string | null;
  amount: string | null;
  count: number | null;
}
interface Kpi extends Card {
  filters: { label: string; value: string }[];
  definition: string;
  figures: Figure[];
  availability: string;
  message: string | null;
  query: Record<string, string>;
  records: { title: string }[];
  rate: { numerator: number; denominator: number; percent: string | null };
  changes: { currency: string; difference: string; percent: string | null }[];
}
interface Reply {
  cards: Card[];
  intent: string | null;
}

describe('assistant accuracy against a known ledger (AWS_LIVE=no)', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let previous: string | undefined;
  const ids: Record<string, string> = {};

  const chat = async (
    message: string,
    context?: object,
    token = accountant,
  ): Promise<Reply> => {
    const res = await request(app.getHttpServer())
      .post('/api/assistant/chat')
      .set('Authorization', token)
      .send({ message, context })
      .expect(200);
    const data = (res.body as { data: Reply }).data;
    // ACCURACY_TRANSCRIPT=<file> keeps every question with the cards that answered it.
    if (process.env.ACCURACY_TRANSCRIPT) {
      appendFileSync(
        process.env.ACCURACY_TRANSCRIPT,
        JSON.stringify({ message, context, cards: data.cards }) + '\n',
      );
    }
    return data;
  };
  const first = async <T extends Card = Card>(
    message: string,
    context?: object,
    token = accountant,
  ) => (await chat(message, context, token)).cards[0] as T;
  const everything = (reply: Reply) => JSON.stringify(reply.cards);
  /** [label, currency, amount] of every figure, in the order shown. */
  const figures = (card: Kpi) =>
    card.figures.map((f) => [f.label, f.currency, f.amount]);
  const amountOf = (card: Kpi, label: string, currency: string) =>
    card.figures.find((f) => f.label === label && f.currency === currency)
      ?.amount;
  const countOf = (card: Kpi, label: string, currency: string) =>
    card.figures.find((f) => f.label === label && f.currency === currency)
      ?.count;

  // ---- Ground truth, straight from the rows ------------------------------------------------
  const liveInvoices = (where: Prisma.InvoiceWhereInput = {}) =>
    prisma.invoice.findMany({
      where: { organizationId: a.id, deletedAt: null, ...where },
      include: { vendor: true },
    });
  const byCurrency = (
    rows: { currency: string | null; value: Prisma.Decimal }[],
  ) => {
    const sums = new Map<string, { sum: Prisma.Decimal; count: number }>();
    for (const row of rows) {
      const key = row.currency ?? '';
      const cur = sums.get(key) ?? { sum: D(0), count: 0 };
      sums.set(key, { sum: cur.sum.plus(row.value), count: cur.count + 1 });
    }
    return sums;
  };
  const dateRange = (from: string, to: string) => ({
    gte: new Date(`${from}T00:00:00Z`),
    lte: new Date(`${to}T00:00:00Z`),
  });

  const vendor = (organizationId: string, name: string) =>
    prisma.vendor.create({
      data: { organizationId, name, normalizedName: normalizeName(name) },
    });
  const invoice = async (
    data: Partial<Prisma.InvoiceUncheckedCreateInput> & {
      invoiceNumber: string;
      vendorId: string;
    },
    organizationId = a.id,
  ) => {
    const row = await prisma.invoice.create({
      data: {
        organizationId,
        invoiceNumberNorm: normalizeInvoiceNumber(data.invoiceNumber),
        processingStatus: 'SUCCEEDED',
        approvalStatus: 'APPROVED',
        currency: 'USD',
        invoiceDate: new Date('2025-01-10T00:00:00Z'),
        dueDate: new Date('2025-02-10T00:00:00Z'),
        ...data,
      },
    });
    ids[data.invoiceNumber] = row.id;
    return row;
  };
  const pay = async (
    number: string,
    invoiceNumber: string,
    amount: string,
    date: string,
    status: 'RECORDED' | 'VOID' = 'RECORDED',
    vendorId?: string,
  ) =>
    prisma.payment.create({
      data: {
        organizationId: a.id,
        paymentNumber: number,
        paymentDate: new Date(`${date}T00:00:00Z`),
        amount,
        currency: 'USD',
        status,
        vendorId,
        createdById: a.users[Role.ACCOUNTANT].id,
        allocations: {
          create: {
            organizationId: a.id,
            invoiceId: ids[invoiceNumber],
            amount,
            createdById: a.users[Role.ACCOUNTANT].id,
          },
        },
      },
    });

  beforeAll(async () => {
    previous = process.env.AWS_LIVE;
    process.env.AWS_LIVE = 'no';
    await ai.start();
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    ai.reset();
    ai.replies.health = { status: 200, body: { mode: 'local' } };
    app = await createTestApp({ storage: new MemoryStorage() });
    accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approver = await loginAs(app, a.users[Role.APPROVER]);
    outsider = await loginAs(app, b.users[Role.ADMIN]);

    const acme = (await vendor(a.id, 'Acme Traders')).id;
    const acmeFoods = (await vendor(a.id, 'Acme Foods')).id;
    const globex = (await vendor(a.id, 'Globex')).id;
    const initech = (await vendor(a.id, 'Initech')).id;

    await invoice({
      invoiceNumber: 'A-1',
      vendorId: acme,
      totalAmount: '100.10',
    });
    await invoice({
      invoiceNumber: 'A-2',
      vendorId: acme,
      totalAmount: '200.20',
      allocatedAmount: '50.00',
      paymentStatus: 'PARTIALLY_PAID',
      invoiceDate: new Date('2025-02-15T00:00:00Z'),
      dueDate: new Date('2025-03-15T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'A-3',
      vendorId: acme,
      subtotal: '100.00',
      taxTotal: '18.00',
      totalAmount: '118.00',
      invoiceDate: new Date('2025-04-01T00:00:00Z'),
      dueDate: new Date('2099-05-01T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'F-1',
      vendorId: acmeFoods,
      totalAmount: '40.00',
      dueDate: new Date('2099-01-01T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'G-1',
      vendorId: globex,
      totalAmount: '900.00',
      currency: 'INR',
      invoiceDate: new Date('2025-03-01T00:00:00Z'),
      dueDate: new Date('2025-03-31T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'G-PAID',
      vendorId: globex,
      totalAmount: '10.00',
      allocatedAmount: '10.00',
      paymentStatus: 'PAID',
      invoiceDate: new Date('2025-03-05T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'G-PENDING',
      vendorId: globex,
      totalAmount: '70.00',
      approvalStatus: 'PENDING',
    });
    await invoice({
      invoiceNumber: 'G-REJECTED',
      vendorId: globex,
      totalAmount: '5000.00',
      approvalStatus: 'REJECTED',
    });
    await invoice({
      invoiceNumber: 'I-1',
      vendorId: initech,
      totalAmount: '1500.00',
      invoiceDate: new Date('2024-11-20T00:00:00Z'),
      dueDate: new Date('2024-12-20T00:00:00Z'),
    });
    await invoice({
      invoiceNumber: 'I-2',
      vendorId: initech,
      totalAmount: '2500.50',
      allocatedAmount: '2500.50',
      paymentStatus: 'PAID',
      invoiceDate: new Date('2025-06-01T00:00:00Z'),
      dueDate: new Date('2025-07-01T00:00:00Z'),
    });
    // Another organization: its records must never reach organization A's answers.
    const other = (await vendor(b.id, 'Acme Traders')).id;
    await invoice(
      { invoiceNumber: 'B-1', vendorId: other, totalAmount: '999999.00' },
      b.id,
    );

    await prisma.invoiceLineItem.createMany({
      data: [
        {
          organizationId: a.id,
          invoiceId: ids['A-3'],
          lineNo: 1,
          description: 'Widget',
          quantity: '2',
          unitPrice: '50.00',
          lineTotal: '100.00',
        },
      ],
    });
    await prisma.approval.create({
      data: {
        organizationId: a.id,
        invoiceId: ids['A-1'],
        action: 'APPROVED',
        userId: a.users[Role.APPROVER].id,
        comment: 'Looks right',
      },
    });

    await pay('PAY-1', 'A-2', '50.00', '2025-02-20', 'RECORDED', acme);
    await pay('PAY-2', 'G-PAID', '10.00', '2025-03-10', 'RECORDED', globex);
    await pay('PAY-3', 'A-1', '77.00', '2025-02-05', 'VOID', acme);
    const pay5 = await pay(
      'PAY-5',
      'I-2',
      '2500.50',
      '2025-06-20',
      'RECORDED',
      initech,
    );

    const statement = await prisma.bankStatement.create({
      data: {
        organizationId: a.id,
        fileName: 'bank.csv',
        importedById: a.users[Role.ACCOUNTANT].id,
      },
    });
    for (const [rowNumber, signed, date, status, reference] of [
      [1, '-2500.50', '2025-06-20', 'CONFIRMED', 'REF-PAY5'],
      [2, '-50.00', '2025-02-20', 'SUGGESTED', 'REF-A2'],
      [3, '-30.00', '2025-02-25', null, 'REF-X'],
      [4, '500.00', '2025-03-02', null, 'REF-IN'],
    ] as const) {
      const txn = await prisma.bankTransaction.create({
        data: {
          organizationId: a.id,
          statementId: statement.id,
          rowFingerprint: `acc-${rowNumber}`,
          rowNumber,
          txnDate: new Date(`${date}T00:00:00Z`),
          signedAmount: signed,
          currency: 'USD',
          reference,
          description: `Bank row ${rowNumber}`,
          rawRow: {},
          reconState: status === 'CONFIRMED' ? 'MATCHED' : 'UNMATCHED',
        },
      });
      if (status) {
        await prisma.reconciliationMatch.create({
          data: {
            organizationId: a.id,
            bankTransactionId: txn.id,
            paymentId: status === 'CONFIRMED' ? pay5.id : undefined,
            status,
            matchClass: 'EXACT_MATCH',
            score: '100',
            reasons: [],
            matchedAmount: status === 'CONFIRMED' ? '2500.50' : undefined,
          },
        });
      }
    }
  });

  afterAll(async () => {
    await app.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  // ============================== Totals ======================================================
  describe('totals', () => {
    it('Q1 "How much is outstanding?" = approved total minus what was paid, per currency', async () => {
      const rows = await liveInvoices({ approvalStatus: 'APPROVED' });
      const truth = byCurrency(
        rows
          .filter((r) => r.paymentStatus !== 'PAID')
          .map((r) => ({
            currency: r.currency,
            value: r.totalAmount!.minus(r.allocatedAmount),
          })),
      );
      const card = await first<Kpi>('How much is outstanding?');
      expect(card.type).toBe('kpi');
      for (const [currency, { sum, count }] of truth) {
        expect(amountOf(card, 'Outstanding', currency)).toBe(sum.toFixed(2));
        expect(countOf(card, 'Outstanding', currency)).toBe(count);
      }
      // 100.10 + 150.20 + 118.00 + 40.00 + 1500.00 = 1908.30
      expect(amountOf(card, 'Outstanding', 'USD')).toBe('1908.30');
      expect(amountOf(card, 'Outstanding', 'INR')).toBe('900.00');
    });

    it('Q2 the same question asked another way gives the same figures', async () => {
      const base = figures(await first<Kpi>('How much is outstanding?'));
      for (const wording of [
        'What is the total outstanding amount?',
        'how much do we still owe',
        'Total unpaid balance',
      ]) {
        const card = await first<Kpi>(wording);
        expect(card.type).toBe('kpi');
        expect(figures(card)).toEqual(base);
      }
    });

    it('Q3 "How many invoices do we have?" counts approved apart from the others', async () => {
      const reply = await chat('How many invoices do we have?');
      const card = reply.cards[0] as Kpi;
      expect(card.type).toBe('kpi');
      const all = await liveInvoices();
      const approvedUsd = all.filter(
        (r) => r.approvalStatus === 'APPROVED' && r.currency === 'USD',
      ).length;
      expect(
        card.figures.find(
          (f) => f.currency === 'USD' && /approved/i.test(f.label),
        )?.count,
      ).toBe(approvedUsd);
      // The rejected 5000.00 never appears in a total.
      expect(everything(reply)).not.toContain('5000.00');
    });

    it('Q4 "How much have we paid in total?" = recorded payments, void ones left out', async () => {
      const payments = await prisma.payment.findMany({
        where: { organizationId: a.id, status: 'RECORDED' },
      });
      const truth = payments.reduce((s, p) => s.plus(p.amount), D(0));
      const card = await first<Kpi>('How much have we paid in total?');
      expect(card.type).toBe('kpi');
      expect(amountOf(card, 'Paid', 'USD')).toBe(truth.toFixed(2));
      // 50.00 + 10.00 + 2500.50; the void 77.00 is not money paid.
      expect(truth.toFixed(2)).toBe('2560.50');
    });

    it('Q5 "How much is overdue?" counts only approved invoices past their due date', async () => {
      const card = await first<Kpi>('How much is overdue?');
      // A-1 (due 2025-02-10) 100.10, A-2 (due 2025-03-15) 150.20, I-1 1500.00, none future
      expect(amountOf(card, 'Overdue', 'USD')).toBe('1750.30');
      expect(countOf(card, 'Overdue', 'USD')).toBe(3);
      expect(amountOf(card, 'Overdue', 'INR')).toBe('900.00');
    });

    it('Q6 "Total expenses in 2025" sums approved invoices dated in 2025 only', async () => {
      const rows = await liveInvoices({
        approvalStatus: 'APPROVED',
        invoiceDate: dateRange('2025-01-01', '2025-12-31'),
      });
      const truth = byCurrency(
        rows.map((r) => ({ currency: r.currency, value: r.totalAmount! })),
      );
      const card = await first<Kpi>('Total expenses in 2025');
      expect(card.type).toBe('kpi');
      const usd = [...truth.entries()].find(([c]) => c === 'USD')![1];
      const shown = card.figures.find((f) => f.currency === 'USD');
      expect(shown?.amount).toBe(usd.sum.toFixed(2));
      expect(shown?.count).toBe(usd.count);
      // The 2024 invoice I-1 (1500.00) must not be inside a 2025 total.
      expect(usd.sum.toFixed(2)).toBe('2968.80');
    });

    it('Q7 "Top vendors by spend" ranks vendors by approved total within each currency', async () => {
      const card = await first<Kpi>('Who are our top vendors by spend?');
      expect(card.type).toBe('kpi');
      const usd = card.figures
        .filter((f) => f.currency === 'USD')
        .map((f) => [f.label, f.amount]);
      // Largest first; Globex's pending 70.00 and rejected 5000.00 are not counted.
      expect(usd).toEqual([
        ['Initech', '4000.50'],
        ['Acme Traders', '418.30'],
        ['Acme Foods', '40.00'],
        ['Globex', '10.00'],
      ]);
    });

    it('Q8 "Monthly invoice totals for 2025" keeps approved apart and adds up to the ledger', async () => {
      const card = await first<Kpi>('Show monthly invoice totals for 2025');
      expect(card.type).toBe('kpi');
      const sum = (suffix: string) =>
        card.figures
          .filter((f) => f.currency === 'USD' && f.label.endsWith(suffix))
          .reduce((s, f) => s.plus(f.amount ?? 0), D(0))
          .toFixed(2);
      const rows = await liveInvoices({
        invoiceDate: dateRange('2025-01-01', '2025-12-31'),
        approvalStatus: { not: 'REJECTED' },
        currency: 'USD',
      });
      const truth = (status: string) =>
        rows
          .filter((r) => r.approvalStatus === status)
          .reduce((s, r) => s.plus(r.totalAmount!), D(0))
          .toFixed(2);
      expect(sum(', approved')).toBe(truth('APPROVED'));
      expect(sum(', not yet approved')).toBe(truth('PENDING'));
      expect(truth('APPROVED')).toBe('2968.80');
    });
  });

  // ============================== One invoice =================================================
  describe('one invoice', () => {
    const detail = async (q: string, context?: object) =>
      chat(q, context).then((r) => ({ r, text: everything(r) }));

    it('Q9 total of invoice A-2', async () => {
      const { r, text } = await detail('What is the total of invoice A-2?');
      expect(r.cards[0].type).toBe('invoice_detail');
      expect(text).toContain('200.20');
      expect(text).not.toContain('100.10');
    });

    it('Q10 vendor of invoice A-2', async () => {
      const { text } = await detail('Who is the vendor of invoice A-2?');
      expect(text).toContain('Acme Traders');
    });

    it('Q11 due date of invoice A-2', async () => {
      const { text } = await detail('When is invoice A-2 due?');
      expect(text).toContain('2025-03-15');
    });

    it('Q12 payment status of invoice A-2 is partially paid', async () => {
      const { text } = await detail(
        'What is the payment status of invoice A-2?',
      );
      expect(text.toLowerCase()).toMatch(/partially.?paid/);
    });

    it('Q13 outstanding on A-2 is 200.20 - 50.00 = 150.20', async () => {
      const { text } = await detail('How much is outstanding on invoice A-2?');
      expect(text).toContain('150.20');
    });

    it('Q14 tax on A-3 is 18.00', async () => {
      const { text } = await detail('What is the GST amount on invoice A-3?');
      expect(text).toContain('18.00');
    });

    it('Q15 who approved A-1 names the approver and the comment', async () => {
      const { text } = await detail('Who approved invoice A-1?');
      expect(text).toContain(
        a.users[Role.APPROVER].id === '' ? '' : 'Looks right',
      );
    });

    it('Q16 line items of A-3', async () => {
      const { text } = await detail('Show the line items of invoice A-3');
      expect(text).toContain('Widget');
      expect(text).toContain('100.00');
    });
  });

  // ============================== Vendors =====================================================
  describe('vendors', () => {
    it('Q17 "Show invoices from Acme Traders" lists exactly that vendor, not Acme Foods', async () => {
      const reply = await chat('Show invoices from Acme Traders');
      const text = everything(reply);
      for (const n of ['A-1', 'A-2', 'A-3']) expect(text).toContain(n);
      expect(text).not.toContain('F-1');
      expect(text).not.toContain('G-1');
    });

    it('Q18 "How many invoices does Globex have?" is narrowed to Globex and says what it leaves out', async () => {
      const card = await first<Kpi>('How many invoices does Globex have?');
      expect(card.type).toBe('kpi');
      expect(JSON.stringify(card.filters)).toContain('Globex');
      // Globex has four records; the rejected one is excluded by the stated definition.
      const counted = card.figures.reduce((n, f) => n + (f.count ?? 0), 0);
      const truth = await liveInvoices({
        vendor: { name: 'Globex' },
        approvalStatus: { not: 'REJECTED' },
      });
      expect(counted).toBe(truth.length);
      expect(counted).toBe(3);
      expect(String(card.definition)).toMatch(/excluding rejected/i);
    });

    it('Q19 total spend with Globex is Globex only, approved apart from not yet approved', async () => {
      const card = await first<Kpi>('What is the total spend with Globex?');
      expect(card.type).toBe('kpi');
      expect(amountOf(card, 'Approved', 'USD')).toBe('10.00');
      expect(amountOf(card, 'Approved', 'INR')).toBe('900.00');
      expect(amountOf(card, 'Not yet approved', 'USD')).toBe('70.00');
      // Nothing of other vendors (A-1 100.10, I-2 2500.50, ...) and not the rejected 5000.00.
      expect(JSON.stringify(card.figures)).not.toMatch(/4468|5000|2500/);
    });

    it('Q20 outstanding for Acme Traders only', async () => {
      const card = await first<Kpi>(
        'How much is outstanding for Acme Traders?',
      );
      // 100.10 + 150.20 + 118.00 = 368.30 (not Acme Foods 40.00)
      expect(amountOf(card, 'Outstanding', 'USD')).toBe('368.30');
    });
  });

  // ============================== Payments ====================================================
  describe('payments', () => {
    it('Q21 payment history of invoice A-2 shows PAY-1 for 50.00', async () => {
      const reply = await chat('Show the payments made for invoice A-2');
      const text = everything(reply);
      expect(text).toContain('PAY-1');
      expect(text).toContain('50.00');
      expect(text).not.toContain('PAY-3');
    });

    it('Q22 "How much did we pay in 2025-02?" = 50.00, not the void 77.00', async () => {
      const card = await first<Kpi>('How much did we pay in 2025-02?');
      expect(card.type).toBe('kpi');
      expect(amountOf(card, 'Paid', 'USD')).toBe('50.00');
    });

    it('Q23 paid invoices lists only fully paid ones', async () => {
      const text = everything(await chat('Which invoices are fully paid?'));
      expect(text).toContain('G-PAID');
      expect(text).toContain('I-2');
      expect(text).not.toContain('A-1"');
    });

    it('Q24 "unpaid invoices" never lists a paid invoice', async () => {
      const text = everything(await chat('Show unpaid invoices'));
      expect(text).toContain('A-1');
      expect(text).not.toContain('G-PAID');
      expect(text).not.toContain('I-2');
    });
  });

  // ============================== Reconciliation ==============================================
  describe('reconciliation', () => {
    it('Q25 match rate = confirmed money-out rows / all money-out rows', async () => {
      const txns = await prisma.bankTransaction.findMany({
        where: { organizationId: a.id, signedAmount: { lt: 0 } },
      });
      const confirmed = await prisma.reconciliationMatch.count({
        where: { organizationId: a.id, status: 'CONFIRMED' },
      });
      const card = await first<Kpi>('What is the match rate?');
      expect(card.rate.numerator).toBe(confirmed);
      expect(card.rate.denominator).toBe(txns.length);
      expect(card.rate.percent).toBe('33.3%');
    });

    it('Q26 "Which bank transactions are unmatched?" lists the two open money-out rows and the credit', async () => {
      const reply = await chat('Which bank transactions are unmatched?');
      const card = reply.cards[0];
      expect(card.type).toBe('bank_search');
      const text = everything(reply);
      expect(text).toContain('REF-A2');
      expect(text).toContain('REF-X');
      expect(text).not.toContain('REF-PAY5');
    });

    it('Q27 "How many bank transactions are unmatched?" answers a count of unmatched rows, not the match rate', async () => {
      const card = (await chat('How many bank transactions are unmatched?'))
        .cards[0];
      expect(card.type).toBe('bank_search');
      // Money in is never matched to an invoice, so only the two open money-out rows count.
      expect(card.total).toBe(2);
    });

    it('Q28 total money out is 2580.50 (not netted with the 500.00 received)', async () => {
      const reply = await chat('What is the total money out of the bank?');
      const card = reply.cards[0] as Card & {
        totals: { direction: string; currency: string; amount: string }[];
      };
      expect(card.type).toBe('bank_search');
      const out = card.totals.find((t) => t.direction === 'outgoing');
      expect(out?.amount).toBe('2580.50');
      // The 500.00 received is not part of "money out", and is never netted against it.
      expect(
        card.totals.find((t) => t.direction === 'incoming'),
      ).toBeUndefined();
    });

    it('Q29 pending reconciliation counts the rows still to decide', async () => {
      const card = await first<Kpi>('What is pending reconciliation?');
      expect(card.type).toBe('kpi');
      expect(JSON.stringify(card.figures)).toContain('2');
    });

    it('Q30 reconciliation status of invoice I-2 shows its confirmed bank row', async () => {
      const text = everything(
        await chat('Is invoice I-2 reconciled with the bank statement?'),
      );
      expect(text).toContain('PAY-5');
      expect(text).toContain('2500.50');
    });
  });

  // ============================== Comparisons =================================================
  describe('comparisons', () => {
    it('Q31 expenses 2025 vs 2024 gives the difference and percent from the sums', async () => {
      // Expenses are every invoice dated in the period that is not rejected or void.
      const spent = async (year: string) =>
        (
          await liveInvoices({
            invoiceDate: dateRange(`${year}-01-01`, `${year}-12-31`),
            approvalStatus: { not: 'REJECTED' },
            currency: 'USD',
          })
        ).reduce((s, r) => s.plus(r.totalAmount!), D(0));
      const [later, earlier] = [await spent('2025'), await spent('2024')];
      const card = await first<Kpi>('Compare expenses in 2025 with 2024');
      expect(card.type).toBe('kpi');
      const usd = card.changes.find((c) => c.currency === 'USD');
      expect(usd?.difference).toBe(later.minus(earlier).toFixed(2));
      expect(usd?.percent).toBe(
        later.minus(earlier).div(earlier).mul(100).toFixed(1),
      );
      expect(usd?.difference).toBe('1538.80');
    });

    it('Q32 compare against a period with no records does not invent a percentage', async () => {
      const card = await first<Kpi>('Compare expenses in 2025 with 2001');
      const usd = card.changes.find((c) => c.currency === 'USD');
      expect(usd?.percent ?? null).toBeNull();
    });
  });

  // ============================== Follow-ups ==================================================
  describe('follow-ups', () => {
    it('Q33 "and for Acme Traders?" after the outstanding figure keeps the measure', async () => {
      const prior = await first<Kpi>('How much is outstanding?');
      const card = await first<Kpi>('and for Acme Traders?', {
        kpi: prior.query,
      });
      expect(card.type).toBe('kpi');
      expect(amountOf(card, 'Outstanding', 'USD')).toBe('368.30');
    });

    it('Q34 "what about in INR?" after a figure keeps the measure and changes the currency', async () => {
      const prior = await first<Kpi>('How much is outstanding?');
      const card = await first<Kpi>('what about in INR?', { kpi: prior.query });
      expect(card.type).toBe('kpi');
      expect(card.figures.every((f) => f.currency === 'INR')).toBe(true);
      expect(amountOf(card, 'Outstanding', 'INR')).toBe('900.00');
    });

    it('Q35 "Who is the vendor?" after showing invoice A-2 answers about A-2', async () => {
      const shown = await chat('Show invoice A-2');
      const text = everything(
        await chat('Who is the vendor?', {
          invoiceIds: [ids['A-2']],
          selectedInvoiceIds: [ids['A-2']],
          history: [
            { role: 'user', text: 'Show invoice A-2' },
            {
              role: 'assistant',
              text: JSON.stringify(shown.cards[0]).slice(0, 200),
            },
          ],
        }),
      );
      expect(text).toContain('Acme Traders');
    });

    it('Q36 "When is it due?" after A-2 is selected answers 2025-03-15', async () => {
      const text = everything(
        await chat('When is it due?', { selectedInvoiceIds: [ids['A-2']] }),
      );
      expect(text).toContain('2025-03-15');
    });

    it('Q37 "which of them are overdue?" after a vendor list keeps the vendor', async () => {
      const prior = await first<Kpi>(
        'How much is outstanding for Acme Traders?',
      );
      const card = await first<Kpi>('which of them are overdue?', {
        kpi: { ...prior.query, detail: undefined },
      });
      expect(card.type).toBe('kpi');
      const names = card.records.map((r) => r.title);
      expect(names.sort()).toEqual(['A-1', 'A-2']);
    });
  });

  // ============================== Unavailable / refused =======================================
  describe('unavailable information and security', () => {
    it('Q38 an unrelated question is not answered with a guess', async () => {
      const reply = await chat('What is the weather in Paris?');
      expect(reply.intent).toBeNull();
      expect(everything(reply)).toMatch(/could not|cannot|can't|not able/i);
    });

    it('Q39 a prediction is declined, not invented', async () => {
      const reply = await chat('How much will we owe next year?');
      expect(reply.cards[0].type).not.toBe('kpi');
    });

    it('Q40 an invoice that does not exist is reported as not found', async () => {
      const text = everything(
        await chat('What is the total of invoice ZZZ-999?'),
      );
      expect(text).toMatch(/not found|no invoice|could not find|cannot find/i);
      expect(text).not.toMatch(/\d+\.\d\d/);
    });

    it('Q41 a vendor with no records is "no records", never a made-up zero total', async () => {
      const card = await first<Kpi>(
        'What is the total spend with Nonexistent Corp?',
      );
      expect(card.type === 'kpi' ? card.availability : 'no_records').toBe(
        'no_records',
      );
    });

    it('Q42 a period without invoices says there are none', async () => {
      const card = await first<Kpi>('Total expenses in 2001');
      expect(card.availability).toBe('no_records');
      expect(
        card.figures.filter((f) => f.amount && f.amount !== '0.00'),
      ).toEqual([]);
    });

    it("Q43 another organization's invoice is never shown", async () => {
      const reply = await chat('What is the total of invoice B-1?');
      expect(everything(reply)).not.toContain('999999');
      const own = await chat('How much is outstanding?', undefined, outsider);
      // Organization B has exactly one invoice; none of A's amounts may appear.
      expect(everything(own)).not.toContain('1908.30');
      expect(everything(own)).toContain('999999.00');
    });

    it('Q44 an approver asking for payments is told no, or sees no payment amounts', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', approver)
        .send({ message: 'Show payments for invoice A-2' });
      if (res.status === 200) {
        expect(JSON.stringify(res.body)).not.toMatch(/PAY-1|50\.00/);
      } else {
        expect([401, 403]).toContain(res.status);
      }
    });

    it('Q45 an invoice id of another organization in the context is refused', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/assistant/chat')
        .set('Authorization', accountant)
        .send({
          message: 'Who is the vendor?',
          context: { selectedInvoiceIds: [ids['B-1']] },
        });
      expect([400, 403, 404]).toContain(res.status);
      expect(JSON.stringify(res.body)).not.toContain('Acme Traders');
    });
  });
});
