// What a person is told about each bank row: findings, filters, search, the
// overview figures and the payments offered for matching by hand.
import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { data, Payment } from './helpers/payment-api';
import {
  csv,
  reconciliationApi,
  rowNamed,
  Statement,
  Txn,
} from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Explained extends Txn {
  finding: {
    code: string;
    reason: string;
    action: string;
    difference: string | null;
  };
}
interface Detail extends Omit<Statement, 'transactions'> {
  transactions: Explained[];
  summary: Statement['summary'] & {
    byCategory: Record<string, number>;
    amounts: {
      currency: string;
      outgoing: string;
      matched: string;
      unmatched: string;
    }[];
  };
}

describe('reconciliation findings', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let outsider: string;
  let statement: Statement;
  let partial: Payment;
  const api = reconciliationApi(
    () => app,
    () => accountant,
  );

  const detail = async (query = '') =>
    data<Detail>(
      (await api.get(`/reconciliation/${statement.id}${query}`).expect(200))
        .body,
    );
  const names = async (query: string) =>
    (await detail(query)).transactions.map((t) => t.description);

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    outsider = await loginAs(app, b.users.ADMIN);
    const { id: vendorId } = await makeVendor(prisma, a.id, 'Northwind');
    const invoice = await makeInvoice(prisma, a.id, '600.00', {
      vendorId,
      invoiceNumber: 'NW-100',
    });
    const res = await api
      .send('/payments')
      .send({
        vendorId,
        paymentDate: '2026-12-10',
        amount: '600.00',
        currency: 'USD',
        reference: 'REF-PART',
        allocations: [{ invoiceId: invoice.id, amount: '600.00' }],
      })
      .expect(201);
    partial = data<Payment>(res.body);
    statement = await api.imported(
      csv(
        '2026-12-10,PART PAYMENT,REF-PART,350.00,,USD',
        '2026-12-11,UNKNOWN CARD,,18.40,,USD',
        '2026-12-12,CUSTOMER RECEIPT,,,90.00,USD',
      ),
    );
    await api.send(`/reconciliation/${statement.id}/run`).expect(200);
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('explains each row with its difference and next step', async () => {
    const loaded = await detail();
    const part = rowNamed(loaded, 'PART') as Explained;
    expect(part.finding).toMatchObject({
      code: 'PARTIAL',
      difference: '250.00',
    });
    expect(part.finding.reason).toContain(partial.paymentNumber);
    const unknown = rowNamed(loaded, 'UNKNOWN') as Explained;
    expect(unknown.finding.code).toBe('UNMATCHED');
    expect(unknown.finding.reason).toContain('No open payment is 18.40 USD');
    expect(unknown.finding.action).toBeTruthy();
    expect((rowNamed(loaded, 'RECEIPT') as Explained).finding.code).toBe(
      'MONEY_IN',
    );
    expect(loaded.summary.byCategory).toMatchObject({
      PARTIAL: 1,
      UNMATCHED: 1,
      MONEY_IN: 1,
    });
    expect(loaded.summary.amounts).toEqual([
      {
        currency: 'USD',
        outgoing: '368.40',
        matched: '0.00',
        unmatched: '368.40',
      },
    ]);
  });

  it('filters by exception, searches and sorts', async () => {
    expect(await names('?category=UNMATCHED')).toEqual(['UNKNOWN CARD']);
    expect(await names('?q=nw-100')).toEqual(['PART PAYMENT']);
    expect(await names('?q=18.40')).toEqual(['UNKNOWN CARD']);
    expect(await names('?sort=date:desc')).toEqual([
      'CUSTOMER RECEIPT',
      'UNKNOWN CARD',
      'PART PAYMENT',
    ]);
    expect((await names('?sort=amount:desc'))[0]).toBe('PART PAYMENT');
    await api.get(`/reconciliation/${statement.id}?category=NOPE`).expect(400);
    await api
      .get(`/reconciliation/${statement.id}?sort=rawRow:asc`)
      .expect(400);
  });

  it('offers payments to match by hand, within the organization', async () => {
    const row = rowNamed(await detail(), 'UNKNOWN');
    const path = `/reconciliation/transactions/${row.id}/candidates`;
    const candidates = data<Record<string, string>[]>(
      (await api.get(path).expect(200)).body,
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      paymentId: partial.id,
      unmatchedAmount: '600.00',
      difference: '-581.60',
      matchable: '18.40',
    });
    await api.get(path, outsider).expect(404);
  });

  it('gives organization figures, and only its own', async () => {
    const mine = data<Detail['summary'] & { statements: number }>(
      (await api.get('/reconciliation/overview').expect(200)).body,
    );
    expect(mine).toMatchObject({ statements: 1, outgoing: 2 });
    const theirs = data<{ statements: number; amounts: unknown[] }>(
      (await api.get('/reconciliation/overview', outsider).expect(200)).body,
    );
    expect(theirs).toMatchObject({ statements: 0, amounts: [] });
  });
});
