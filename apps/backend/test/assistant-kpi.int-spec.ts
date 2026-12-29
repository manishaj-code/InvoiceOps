// Phase 13D: the KPI cards of the chat against records written directly to the database, in
// both AWS modes. The AI service is a fake that reports its mode; this is not a Bedrock test.
import { INestApplication } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeName } from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { FakeAiService, fakeInterpretation } from './helpers/fake-ai';
import { MemoryStorage } from './helpers/memory-storage';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const ai = new FakeAiService();

interface Card {
  type: string;
  scope: string;
  query: Record<string, string>;
  periodLabel: string;
  figures: {
    label: string;
    currency: string | null;
    amount: string | null;
    count: number | null;
  }[];
  rate: { numerator: number; denominator: number; percent: string | null };
  records: { title: string; amount: string; kind: string }[];
  moreRecords: number;
  availability: string;
  changes: { currency: string; difference: string; percent: string | null }[];
  notes: string[];
  choices: string[];
  text: string;
}
const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;

const MODES = [
  ['AWS_LIVE=yes', 'live', 'yes'],
  ['AWS_LIVE=no', 'local', 'no'],
] as const;

describe.each(MODES)('assistant KPIs with %s', (_l, mode, awsLive) => {
  const live = mode === 'live';
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let previous: string | undefined;
  let statementId: string;
  const ids: Record<string, string> = {};

  const post = (token: string, message: string, context?: object) =>
    request(app.getHttpServer())
      .post('/api/assistant/chat')
      .set('Authorization', token)
      .send({ message, context });

  /** The model's reading is only used in live mode; local mode must reach it by itself. */
  const ask = async (
    message: string,
    intent: string,
    params: Record<string, string> = {},
    context?: object,
    token = accountant,
  ): Promise<Card> => {
    ai.replies.interpret = fakeInterpretation(intent, params);
    const res = await post(token, message, context).expect(200);
    return dataOf<{ cards: Card[] }>(res).cards[0];
  };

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

  beforeAll(async () => {
    previous = process.env.AWS_LIVE;
    process.env.AWS_LIVE = awsLive;
    await ai.start();
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    ai.reset();
    ai.replies.health = { status: 200, body: { mode } };
    app = await createTestApp({ storage: new MemoryStorage() });
    accountant = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approver = await loginAs(app, a.users[Role.APPROVER]);
    outsider = await loginAs(app, b.users[Role.ADMIN]);

    const acme = (await vendor(a.id, 'Acme Traders')).id;
    const acmeFoods = (await vendor(a.id, 'Acme Foods')).id;
    const globex = (await vendor(a.id, 'Globex')).id;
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
    });
    await invoice({
      invoiceNumber: 'G-PAID',
      vendorId: globex,
      totalAmount: '10.00',
      allocatedAmount: '10.00',
      paymentStatus: 'PAID',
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
    // Another organization's records must never be counted.
    const other = (await vendor(b.id, 'Acme Traders')).id;
    await invoice(
      { invoiceNumber: 'B-1', vendorId: other, totalAmount: '999999.00' },
      b.id,
    );

    const statement = await prisma.bankStatement.create({
      data: {
        organizationId: a.id,
        fileName: 'bank.csv',
        importedById: a.users[Role.ACCOUNTANT].id,
        skippedRows: 2,
      },
    });
    statementId = statement.id;
    // Three money-out rows (one confirmed, one only suggested) and one money-in row.
    for (const [rowNumber, signed, status] of [
      [1, '-100.00', 'CONFIRMED'],
      [2, '-20.00', 'SUGGESTED'],
      [3, '-30.00', null],
      [4, '500.00', null],
    ] as const) {
      const txn = await prisma.bankTransaction.create({
        data: {
          organizationId: a.id,
          statementId,
          rowFingerprint: `row-${rowNumber}`,
          rowNumber,
          txnDate: new Date('2025-02-01T00:00:00Z'),
          signedAmount: signed,
          currency: 'USD',
          rawRow: {},
        },
      });
      if (status) {
        await prisma.reconciliationMatch.create({
          data: {
            organizationId: a.id,
            bankTransactionId: txn.id,
            status,
            matchClass: 'EXACT_MATCH',
            score: '100',
            reasons: [],
          },
        });
      }
    }

    // Matched amount of the confirmed row, as the matching service records it.
    await prisma.reconciliationMatch.updateMany({
      where: { organizationId: a.id, status: 'CONFIRMED' },
      data: { matchedAmount: '100.00' },
    });
    await prisma.bankTransaction.updateMany({
      where: { organizationId: a.id, rowNumber: 1 },
      data: { reconState: 'MATCHED' },
    });
    // Two real payments, one void payment and one reversed allocation.
    for (const [number, invoiceNumber, amount, date, status, reversed] of [
      ['PAY-1', 'A-2', '50.00', '2025-02-05', 'RECORDED', false],
      ['PAY-2', 'G-PAID', '10.00', '2025-03-01', 'RECORDED', false],
      ['PAY-3', 'A-1', '77.00', '2025-02-05', 'VOID', false],
      ['PAY-4', 'F-1', '88.00', '2025-02-05', 'RECORDED', true],
    ] as const) {
      await prisma.payment.create({
        data: {
          organizationId: a.id,
          paymentNumber: number,
          paymentDate: new Date(`${date}T00:00:00Z`),
          amount,
          currency: 'USD',
          status,
          createdById: a.users[Role.ACCOUNTANT].id,
          allocations: {
            create: {
              organizationId: a.id,
              invoiceId: ids[invoiceNumber],
              amount,
              createdById: a.users[Role.ACCOUNTANT].id,
              reversedAt: reversed ? new Date() : null,
            },
          },
        },
      });
    }
  });

  beforeEach(() => {
    ai.calls = [];
  });

  afterAll(async () => {
    await app.close();
    await ai.stop();
    await prisma.$disconnect();
    if (previous === undefined) delete process.env.AWS_LIVE;
    else process.env.AWS_LIVE = previous;
  });

  it('keeps outstanding per currency, with partial payments, approved only', async () => {
    const card = await ask('How much is outstanding?', 'kpi_outstanding');
    expect(card.scope).toBe('organization');
    expect(card.periodLabel).toBe('All time');
    expect(rows(card)).toEqual([
      ['Outstanding', 'INR', '900.00', 1],
      // 100.10 + (200.20 - 50.00) + 40.00
      ['Outstanding', 'USD', '290.30', 3],
      // How much of it is late, and how much is not due yet: they add up to the total.
      ['Overdue', 'INR', '900.00', 1],
      ['Not yet due', 'INR', '0.00', 0],
      ['Overdue', 'USD', '250.30', 2],
      ['Not yet due', 'USD', '40.00', 1],
    ]);
    // A total is the figures alone, not the invoices behind it.
    expect(card.records).toEqual([]);
    expect(card.moreRecords).toBe(0);
  });

  it('lists the invoices behind outstanding only when they are asked for', async () => {
    const card = await ask('Which invoices are unpaid?', 'kpi_outstanding');
    expect(card.records.length).toBeGreaterThan(0);
    // The list question is not a summary: no overdue split is added to it.
    expect(rows(card).map((row) => row[0])).toEqual([
      'Outstanding',
      'Outstanding',
    ]);
  });

  it('counts what is overdue without listing it', async () => {
    const card = await ask('How many invoices are overdue?', 'kpi_overdue');
    expect(rows(card)).toEqual([
      ['Overdue', 'INR', '900.00', 1],
      ['Overdue', 'USD', '250.30', 2],
    ]);
    expect(card.records).toEqual([]);
  });

  it('lists as overdue only what is past due', async () => {
    const card = await ask('Which invoices are overdue?', 'kpi_overdue');
    expect(card.figures.map((f) => [f.currency, f.amount])).toEqual([
      ['INR', '900.00'],
      ['USD', '250.30'],
    ]);
    expect(card.records.map((r) => r.title).sort()).toEqual([
      'A-1',
      'A-2',
      'G-1',
    ]);
  });

  it('counts confirmed money-out rows over all money-out rows', async () => {
    const card = await ask('What is the match rate?', 'kpi_match_rate');
    expect(card.rate).toEqual({
      numerator: 1,
      denominator: 3,
      percent: '33.3%',
    });
  });

  it('has no match rate for a period without bank debits', async () => {
    const card = await ask('match rate in 2001', 'kpi_match_rate', {
      period: '2001',
    });
    expect(card.rate).toEqual({ numerator: 0, denominator: 0, percent: null });
  });

  it('keeps approved apart from not yet approved and leaves out rejected', async () => {
    const card = await ask(
      'How many invoices do we have?',
      'kpi_invoice_totals',
    );
    expect(card.figures).toEqual([
      {
        label: 'Approved',
        currency: 'INR',
        amount: '900.00',
        count: 1,
        unit: 'invoice',
      },
      {
        label: 'Approved',
        currency: 'USD',
        amount: '350.30',
        count: 4,
        unit: 'invoice',
      },
      {
        label: 'Not yet approved',
        currency: 'USD',
        amount: '70.00',
        count: 1,
        unit: 'invoice',
      },
    ]);
  });

  it('ranks vendors within each currency', async () => {
    const card = await ask('Who are the top vendors?', 'kpi_top_vendors');
    expect(card.figures.map((f) => [f.currency, f.label, f.amount])).toEqual([
      ['INR', 'Globex', '900.00'],
      ['USD', 'Acme Traders', '300.30'],
      ['USD', 'Acme Foods', '40.00'],
      ['USD', 'Globex', '10.00'],
    ]);
  });

  it('asks which vendor when several match, and answers the choice', async () => {
    const card = await ask(
      'How much is outstanding for Acme?',
      'kpi_outstanding',
      { vendor: 'Acme' },
    );
    expect(card.type).toBe('clarification');
    expect(card.choices).toEqual([
      'How much is outstanding for Acme Foods',
      'How much is outstanding for Acme Traders',
    ]);
    const chosen = await ask(card.choices[1], 'kpi_outstanding', {
      vendor: 'Acme Traders',
    });
    expect(chosen.figures[0]).toEqual({
      label: 'Outstanding',
      currency: 'USD',
      amount: '250.30',
      count: 2,
      unit: 'invoice',
    });
    // The total is followed by its split into overdue and not yet due.
    expect(chosen.figures.map((f) => f.label)).toEqual([
      'Outstanding',
      'Overdue',
      'Not yet due',
    ]);
  });

  it('says so when no vendor matches', async () => {
    const card = await ask('overdue for Initech', 'kpi_overdue', {
      vendor: 'Initech',
    });
    expect(card.text).toBe('I found no vendor matching "Initech".');
  });

  it('keeps the figure and vendor of the previous answer in a follow-up', async () => {
    const card = await ask(
      'and in 2025?',
      'kpi_outstanding',
      { period: '2025' },
      { kpi: { intent: 'kpi_outstanding', vendor: 'Acme Traders' } },
    );
    expect(card.query).toEqual({
      intent: 'kpi_outstanding',
      vendor: 'Acme Traders',
      period: '2025',
      detail: 'summary',
    });
    expect(card.figures[0]).toMatchObject({ amount: '250.30' });
  });

  it('limits a question to the current upload', async () => {
    const card = await ask(
      'how much is outstanding on these invoices',
      'kpi_outstanding',
      { scope: 'current_upload' },
      { invoiceIds: [ids['A-1']] },
    );
    expect(card.scope).toBe('current_upload');
    expect(card.figures[0]).toEqual({
      label: 'Outstanding',
      currency: 'USD',
      amount: '100.10',
      count: 1,
      unit: 'invoice',
    });
    expect(card.figures.map((f) => f.label)).toEqual([
      'Outstanding',
      'Overdue',
      'Not yet due',
    ]);
  });

  it('reports the skipped rows of the uploaded statement', async () => {
    const card = await ask(
      'match rate for this upload',
      'kpi_match_rate',
      { scope: 'current_upload' },
      { statementId },
    );
    expect(card.notes).toContain(
      'Rows skipped when this statement was imported: 2.',
    );
  });

  it("refuses another organization's ids and the approver", async () => {
    ai.replies.interpret = fakeInterpretation('kpi_outstanding', {
      scope: 'current_upload',
    });
    await post(outsider, 'outstanding on these invoices', {
      invoiceIds: [ids['A-1']],
    }).expect(404);
    ai.replies.interpret = fakeInterpretation('kpi_match_rate', {
      scope: 'current_upload',
    });
    await post(outsider, 'match rate for this upload', { statementId }).expect(
      404,
    );
    await post(approver, 'How much is outstanding?').expect(403);
  });

  it('rejects a follow-up context that is not a supported query', async () => {
    await post(accountant, 'and last month?', {
      kpi: { intent: 'approve_invoice' },
    }).expect(400);
  });

  const rows = (card: Card) =>
    card.figures.map((f) => [f.label, f.currency, f.amount, f.count]);

  it('totals what was paid, without void payments and reversed allocations', async () => {
    const card = await ask('What is the total paid amount?', 'kpi_paid');
    expect(rows(card)).toEqual([['Paid', 'USD', '60.00', 2]]);
    expect(card.records).toEqual([]);
  });

  it('lists the payments when they are asked for, from the same records as the total', async () => {
    const card = await ask('Show all payments', 'kpi_paid');
    expect(rows(card)).toEqual([['Paid', 'USD', '60.00', 2]]);
    expect(card.records.map((r) => r.title)).toEqual([
      'PAY-2 for G-PAID',
      'PAY-1 for A-2',
    ]);
  });

  it('adds up the unmatched part of money-out rows', async () => {
    const card = await ask(
      'What is the total amount pending reconciliation?',
      'kpi_pending_reconciliation',
    );
    expect(rows(card)).toEqual([['Pending reconciliation', 'USD', '50.00', 2]]);
    // Bank rows are listed by "Show unmatched transactions", not by the total.
    expect(card.records).toEqual([]);
  });

  it('keeps unavailable, no records and zero apart', async () => {
    const unavailable = await ask(
      'What is the total amount pending reconciliation?',
      'kpi_pending_reconciliation',
      {},
      undefined,
      outsider,
    );
    expect(unavailable.availability).toBe('unavailable');
    const none = await ask('total paid in 2001', 'kpi_paid', {
      period: '2001',
    });
    expect(none.availability).toBe('no_records');
    expect(none.figures).toEqual([]);
    const zero = await ask(
      'how much is outstanding on these invoices',
      'kpi_outstanding',
      { scope: 'current_upload' },
      { invoiceIds: [ids['G-PAID']] },
    );
    expect(zero.availability).toBe('available');
    // A real zero, for the total and for both parts of it.
    expect(rows(zero)).toEqual([
      ['Outstanding', 'USD', '0.00', 0],
      ['Overdue', 'USD', '0.00', 0],
      ['Not yet due', 'USD', '0.00', 0],
    ]);
  });

  it('applies the currency of the question to a figure', async () => {
    const card = await ask(
      'How much is outstanding in INR?',
      'kpi_outstanding',
    );
    expect(rows(card)).toEqual([
      ['Outstanding', 'INR', '900.00', 1],
      ['Overdue', 'INR', '900.00', 1],
      ['Not yet due', 'INR', '0.00', 0],
    ]);
    expect(card.query.currency).toBe('INR');
    expect(card.records).toEqual([]);
  });

  it('shows expenses by vendor with approved apart and rejected left out', async () => {
    const card = await ask(
      'Show total expenses by vendor',
      'kpi_expenses_by_vendor',
    );
    expect(rows(card)).toEqual([
      ['Globex, approved', 'INR', '900.00', 1],
      ['Acme Traders, approved', 'USD', '300.30', 2],
      ['Acme Foods, approved', 'USD', '40.00', 1],
      ['Globex, approved', 'USD', '10.00', 1],
      ['Globex, not yet approved', 'USD', '70.00', 1],
    ]);
    expect(card.records).toEqual([]);
  });

  it('lists months, with months without records as zero', async () => {
    const invoices = await ask(
      'monthly invoice volume in INR in 2025',
      'kpi_monthly_invoices',
      { period: '2025' },
    );
    expect(invoices.figures).toHaveLength(12);
    expect(rows(invoices).slice(0, 2)).toEqual([
      ['2025-01, approved', 'INR', '900.00', 1],
      ['2025-02', 'INR', '0.00', 0],
    ]);
    const payments = await ask(
      'monthly payment trends in 2025',
      'kpi_monthly_payments',
      { period: '2025' },
    );
    expect(rows(payments).slice(0, 3)).toEqual([
      ['2025-02', 'USD', '50.00', 1],
      ['2025-03', 'USD', '10.00', 1],
      ['2025-04', 'USD', '0.00', 0],
    ]);
  });

  it('compares two periods, with no percentage from zero', async () => {
    const paid = await ask(
      'compare payments 2025-03 with 2025-02',
      'kpi_compare',
      { period: '2025-03', compareTo: '2025-02', measure: 'paid' },
    );
    expect(paid.changes).toEqual([
      { currency: 'USD', difference: '-40.00', percent: '-80.0' },
    ]);
    const expenses = await ask(
      'compare expenses 2025-01 with 2024-12',
      'kpi_compare',
      { period: '2025-01', compareTo: '2024-12', measure: 'expenses' },
      {
        kpi: {
          intent: 'kpi_compare',
          period: '2024-01',
          compareTo: '2023-12',
          measure: 'paid',
          currency: 'USD',
        },
      },
    );
    expect(expenses.changes.map((c) => c.percent)).toEqual([null, null]);
  });

  it('asks the model only in live mode and writes nothing', async () => {
    const before = await prisma.auditLog.count();
    await ask('How much is outstanding?', 'kpi_outstanding');
    expect(ai.callsTo('POST', '/internal/bedrock/interpret')).toHaveLength(
      live ? 1 : 0,
    );
    expect(await prisma.auditLog.count()).toBe(before);
  });
});
