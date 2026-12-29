// Reconciliation Investigator (docs/35): the routes, the one-transaction confirm,
// roles, stale answers, replays, rollback and isolation.
import './helpers/investigator-env';
import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { InvoicePaymentsService } from '../src/payments/invoice-payments.service';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { codeOf, data } from './helpers/payment-api';
import {
  csv,
  reconciliationApi,
  rowNamed,
  Statement,
} from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Proposal {
  id: string;
  kind: string;
  deductionTotal: string;
}
interface Result {
  rows: {
    transactionId: string;
    status: string;
    proposals: Proposal[];
  }[];
  deductionRules: string[];
}

describe('reconciliation investigator', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let admin: string;
  let accountant: string;
  let outsider: string;
  const api = reconciliationApi(
    () => app,
    () => accountant,
  );
  let sequence = 0;

  /** A vendor with approved invoices and one bank row that pays `paid`. */
  async function scenario(
    paid: string,
    invoices: { total: string; beforeTax?: string }[],
  ) {
    sequence += 1;
    const tag = `Zeta${sequence}`;
    const vendor = await makeVendor(prisma, a.id, tag);
    const made = [];
    for (const [index, spec] of invoices.entries()) {
      made.push(
        await makeInvoice(prisma, a.id, spec.total, {
          vendorId: vendor.id,
          invoiceNumber: `${tag}-${1000 + index}`,
          subtotal: spec.beforeTax,
        }),
      );
    }
    const statement: Statement = await api.imported(
      csv(`2026-11-14,NEFT ${tag},REF-${tag},${paid},,USD`),
    );
    const row = rowNamed(await api.statement(statement.id), tag);
    return { statement, row, invoices: made, vendor };
  }

  const investigate = async (statementId: string, as = accountant) =>
    data<Result>(
      (
        await api
          .send(`/reconciliation/${statementId}/investigate`, as)
          .send({})
          .expect(200)
      ).body,
    );
  const confirm = (txnId: string, proposalId: string, as = admin) =>
    api
      .send(`/reconciliation/transactions/${txnId}/explanation/confirm`, as)
      .send({ proposalId });
  const answer = async (statementId: string) =>
    (await investigate(statementId)).rows[0].proposals[0];
  const written = async (invoiceIds: string[]) => ({
    allocations: await prisma.paymentAllocation.count({
      where: { invoiceId: { in: invoiceIds } },
    }),
    adjustments: await prisma.invoiceAdjustment.count({
      where: { invoiceId: { in: invoiceIds } },
    }),
  });

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    admin = await loginAs(app, a.users.ADMIN);
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    outsider = await loginAs(app, b.users.ADMIN);
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('confirms the worked example: payment, allocations, adjustments, match', async () => {
    const { statement, row, invoices } = await scenario('237800.00', [
      { total: '147500.00', beforeTax: '125000.00' },
      { total: '94400.00', beforeTax: '80000.00' },
    ]);
    const ids = invoices.map((i) => i.id);
    const result = await investigate(statement.id);
    expect(result.deductionRules).toEqual(['TDS 2%']);
    const proposal = result.rows[0].proposals[0];
    expect(proposal.deductionTotal).toBe('4100.00');
    expect(await written(ids)).toEqual({ allocations: 0, adjustments: 0 });

    const refused = await confirm(row.id, proposal.id, accountant).expect(403);
    expect(codeOf(refused.body)).toBe('FORBIDDEN');
    expect(await written(ids)).toEqual({ allocations: 0, adjustments: 0 });

    const key = { 'Idempotency-Key': 'investigate-0001' };
    const first = await confirm(row.id, proposal.id).set(key).expect(200);
    const replay = await confirm(row.id, proposal.id).set(key).expect(200);
    expect(data(replay.body)).toEqual(data(first.body));
    await confirm(row.id, proposal.id).expect(409);

    expect(await written(ids)).toEqual({ allocations: 2, adjustments: 2 });
    for (const invoice of await prisma.invoice.findMany({
      where: { id: { in: ids } },
    })) {
      expect(invoice.paymentStatus).toBe('PAID');
    }
    const txn = await prisma.bankTransaction.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(txn.reconState).toBe('MATCHED');
    for (const action of [
      'payment.create',
      'allocation.create',
      'adjustment.create',
      'match.confirmed',
      'investigation.confirmed',
    ]) {
      expect(
        await prisma.auditLog.count({ where: { action } }),
      ).toBeGreaterThan(0);
    }
    expect((await investigate(statement.id)).rows).toEqual([]);
  });

  it('lets an Accountant confirm an answer with no deduction', async () => {
    const { statement, row } = await scenario('300.00', [
      { total: '100.00' },
      { total: '200.00' },
    ]);
    const proposal = await answer(statement.id);
    await confirm(row.id, proposal.id, accountant).expect(200);
  });

  it('matches a payment that is already recorded', async () => {
    const { statement, row, vendor } = await scenario('450.00', []);
    await api
      .send('/payments')
      .send({
        vendorId: vendor.id,
        paymentDate: '2026-11-14',
        amount: '450.00',
        currency: 'USD',
      })
      .expect(201);
    const proposal = await answer(statement.id);
    expect(proposal.kind).toBe('MATCH_PAYMENT');
    await confirm(row.id, proposal.id, accountant).expect(200);
    expect(await prisma.payment.count({ where: { vendorId: vendor.id } })).toBe(
      1,
    );
  });

  it('refuses an answer the records no longer support', async () => {
    const { statement, row, invoices } = await scenario('700.00', [
      { total: '700.00' },
    ]);
    const proposal = await answer(statement.id);
    await api
      .send(`/invoices/${invoices[0].id}/adjustments`, admin)
      .send({ amount: '1.00', reason: 'Credit note' })
      .expect(201);
    const res = await confirm(row.id, proposal.id).expect(409);
    expect(codeOf(res.body)).toBe('CONFLICT');
    expect((await written([invoices[0].id])).allocations).toBe(0);
  });

  it('rolls every write back when one of them fails', async () => {
    const { statement, row, invoices, vendor } = await scenario('98.00', [
      { total: '100.00', beforeTax: '100.00' },
    ]);
    const proposal = await answer(statement.id);
    const spy = jest
      .spyOn(app.get(InvoicePaymentsService), 'adjustWithin')
      .mockRejectedValueOnce(new Error('adjustment failed'));
    await confirm(row.id, proposal.id).expect(500);
    spy.mockRestore();
    expect(await written([invoices[0].id])).toEqual({
      allocations: 0,
      adjustments: 0,
    });
    expect(await prisma.payment.count({ where: { vendorId: vendor.id } })).toBe(
      0,
    );
    expect(
      await prisma.reconciliationMatch.count({
        where: { bankTransactionId: row.id, status: 'CONFIRMED' },
      }),
    ).toBe(0);
  });

  it('hides another organization behind 404', async () => {
    const { statement, row } = await scenario('55.00', [{ total: '55.00' }]);
    const proposal = await answer(statement.id);
    await api
      .send(`/reconciliation/${statement.id}/investigate`, outsider)
      .send({})
      .expect(404);
    await confirm(row.id, proposal.id, outsider).expect(404);
  });
});
