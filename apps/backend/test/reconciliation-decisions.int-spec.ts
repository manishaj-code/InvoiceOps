// Decisions on matches: TC-REC-07..09, 13 (docs/23), partial and split sums,
// record-payment, concurrency and isolation.
import { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { codeOf, data, Payment } from './helpers/payment-api';
import {
  csv,
  reconciliationApi,
  rowNamed,
  Statement,
} from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

describe('reconciliation decisions', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let outsider: string;
  let vendorId: string;
  const api = reconciliationApi(
    () => app,
    () => accountant,
  );

  const pay = async (amount: string, reference: string, currency = 'USD') => {
    const res = await api
      .send('/payments')
      .send({
        vendorId,
        paymentDate: '2026-12-10',
        amount,
        currency,
        reference,
      })
      .expect(201);
    return data<Payment>(res.body);
  };
  const debit = (name: string, amount: string, reference = '') =>
    `2026-12-10,${name},${reference},${amount},,USD`;
  const match = (
    statement: Statement,
    bankTransactionId: string,
    paymentId: string,
    extra: object = {},
  ) =>
    api
      .send(`/reconciliation/${statement.id}/match`)
      .send({ bankTransactionId, paymentId, ...extra });
  const state = async (id: string) =>
    (await prisma.bankTransaction.findUniqueOrThrow({ where: { id } }))
      .reconState;

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    outsider = await loginAs(app, b.users.ADMIN);
    ({ id: vendorId } = await makeVendor(prisma, a.id, 'Northwind'));
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('confirms a suggestion once, then reverses it with a reason', async () => {
    const payment = await pay('100.00', 'REF-CONFIRM');
    const statement = await api.imported(
      csv(debit('CONFIRM', '100.00', 'REF-CONFIRM')),
    );
    const row = rowNamed(await api.run(statement.id), 'CONFIRM');
    const key = { 'Idempotency-Key': 'confirm-key-0001' };

    const first = await match(statement, row.id, payment.id)
      .set(key)
      .expect(200);
    const replay = await match(statement, row.id, payment.id)
      .set(key)
      .expect(200);
    expect(data(replay.body)).toEqual(data(first.body));
    await match(statement, row.id, payment.id).expect(409);
    expect(await state(row.id)).toBe('MATCHED');
    // A matched payment cannot be voided from under the bank row.
    await api
      .send(`/payments/${payment.id}/void`)
      .send({ reason: 'x' })
      .expect(409);

    const { matchId } = data<{ matchId: string }>(first.body);
    await api
      .send(`/reconciliation/matches/${matchId}/reverse`)
      .send({})
      .expect(400);
    await api
      .send(`/reconciliation/matches/${matchId}/reverse`, outsider)
      .send({ reason: 'x' })
      .expect(404);
    await api
      .send(`/reconciliation/matches/${matchId}/reverse`)
      .send({ reason: 'wrong row' })
      .expect(200);
    expect(await state(row.id)).toBe('UNMATCHED');
    const reversed = await prisma.reconciliationMatch.findUniqueOrThrow({
      where: { id: matchId },
    });
    expect(reversed).toMatchObject({
      status: 'REVERSED',
      reversalReason: 'wrong row',
    });
    expect(
      await prisma.auditLog.count({
        where: { action: { startsWith: 'match.' }, entityId: matchId },
      }),
    ).toBe(2);
  });

  it('TC-REC-08 does not suggest a rejected pair again', async () => {
    const payment = await pay('200.00', 'REF-REJECT');
    const statement = await api.imported(
      csv(debit('REJECT', '200.00', 'REF-REJECT')),
    );
    const row = rowNamed(await api.run(statement.id), 'REJECT');
    await api
      .send(`/reconciliation/${statement.id}/reject-match`)
      .send({ matchId: row.matches[0].id, reason: 'not ours' })
      .expect(200);
    const after = rowNamed(await api.run(statement.id), 'REJECT');
    expect(
      after.matches
        .filter((m) => m.status === 'SUGGESTED')
        .map((m) => m.payment.id),
    ).not.toContain(payment.id);
  });

  it('TC-REC-07 matches by hand, in parts and split, within both amounts', async () => {
    const big = await pay('900.00', 'REF-BIG');
    const small = await pay('150.00', 'REF-SMALL');
    const statement = await api.imported(
      csv(debit('SPLIT ONE', '500.00'), debit('SPLIT TWO', '600.00')),
    );
    const loaded = await api.statement(statement.id);
    const one = rowNamed(loaded, 'SPLIT ONE');
    const two = rowNamed(loaded, 'SPLIT TWO');

    // One row pays parts of two payments.
    await match(statement, one.id, big.id, { amount: '350.00' }).expect(200);
    expect(await state(one.id)).toBe('PARTIALLY_MATCHED');
    const over = await match(statement, one.id, small.id, {
      amount: '150.01',
    }).expect(422);
    expect(codeOf(over.body)).toBe('MATCH_EXCEEDS_AMOUNT');
    await match(statement, one.id, small.id).expect(200);
    expect(await state(one.id)).toBe('MATCHED');

    // One payment is covered by two rows, never by more than its amount.
    await match(statement, two.id, big.id, { amount: '550.01' }).expect(422);
    await match(statement, two.id, big.id).expect(200);
    const sum = await prisma.reconciliationMatch.aggregate({
      where: { paymentId: big.id, status: 'CONFIRMED' },
      _sum: { matchedAmount: true },
    });
    expect(sum._sum.matchedAmount?.toFixed(2)).toBe('900.00');
    expect(await state(two.id)).toBe('PARTIALLY_MATCHED');
  });

  it('TC-REC-13 refuses another currency and money received', async () => {
    const rupees = await pay('50.00', 'REF-INR', 'INR');
    const statement = await api.imported(
      csv(debit('CURRENCY', '50.00'), '2026-12-10,MONEY IN,,,50.00,USD'),
    );
    const loaded = await api.statement(statement.id);
    const wrong = await match(
      statement,
      rowNamed(loaded, 'CURRENCY').id,
      rupees.id,
    ).expect(422);
    expect(codeOf(wrong.body)).toBe('CURRENCY_MISMATCH');
    await match(statement, rowNamed(loaded, 'MONEY IN').id, rupees.id).expect(
      400,
    );
    await api
      .send(
        `/reconciliation/transactions/${rowNamed(loaded, 'MONEY IN').id}/record-payment`,
      )
      .send({ vendorId })
      .expect(400);
  });

  it('lets only one of two concurrent confirmations win', async () => {
    const payment = await pay('75.00', 'REF-RACE');
    const statement = await api.imported(
      csv(debit('RACE A', '75.00'), debit('RACE B', '75.00')),
    );
    const loaded = await api.statement(statement.id);
    const results = await Promise.all(
      ['RACE A', 'RACE B'].map((name) =>
        match(statement, rowNamed(loaded, name).id, payment.id),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(
      await prisma.reconciliationMatch.count({
        where: { paymentId: payment.id, status: 'CONFIRMED' },
      }),
    ).toBe(1);
  });

  it('records a payment from a bank row with its allocation, once', async () => {
    const invoice = await makeInvoice(prisma, a.id, '80.00', { vendorId });
    const statement = await api.imported(
      csv(debit('FROM BANK', '80.00', 'REF-NEW')),
    );
    const row = rowNamed(await api.statement(statement.id), 'FROM BANK');
    const record = (allocation: string, key: string) =>
      api
        .send(`/reconciliation/transactions/${row.id}/record-payment`)
        .set('Idempotency-Key', key)
        .send({
          vendorId,
          allocations: [{ invoiceId: invoice.id, amount: allocation }],
        });

    // A refused allocation leaves no payment behind.
    const before = await prisma.payment.count();
    await record('80.01', 'record-key-bad-1').expect(422);
    expect(await prisma.payment.count()).toBe(before);

    const first = await record('80.00', 'record-key-0001').expect(201);
    const replay = await record('80.00', 'record-key-0001').expect(201);
    expect(data(replay.body)).toEqual(data(first.body));
    expect(await prisma.payment.count()).toBe(before + 1);
    expect(await state(row.id)).toBe('MATCHED');
    const paid = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    expect(paid.paymentStatus).toBe('PAID');
    await api
      .send(`/reconciliation/transactions/${row.id}/record-payment`, outsider)
      .send({ vendorId })
      .expect(404);
  });

  it('confirms all exact suggestions, one audited confirmation each', async () => {
    await pay('11.00', 'REF-BULK-1');
    await pay('12.00', 'REF-BULK-2');
    const statement = await api.imported(
      csv(
        debit('BULK ONE', '11.00', 'REF-BULK-1'),
        debit('BULK TWO', '12.00', 'REF-BULK-2'),
      ),
    );
    await api.run(statement.id);
    await api
      .send(`/reconciliation/${statement.id}/confirm-exact`)
      .send({ confirm: false })
      .expect(400);
    const before = await prisma.auditLog.count({
      where: { action: 'match.confirmed' },
    });
    const res = await api
      .send(`/reconciliation/${statement.id}/confirm-exact`)
      .send({ confirm: true })
      .expect(200);
    expect(data<{ confirmed: unknown[] }>(res.body).confirmed).toHaveLength(2);
    expect(
      await prisma.auditLog.count({ where: { action: 'match.confirmed' } }),
    ).toBe(before + 2);
  });

  it('skips an exact suggestion whose payment was partly matched since the run', async () => {
    const payment = await pay('30.00', 'REF-STALE');
    const statement = await api.imported(
      csv(debit('STALE', '30.00', 'REF-STALE')),
    );
    const row = rowNamed(await api.run(statement.id), 'STALE');
    const other = await api.imported(csv(debit('ELSEWHERE', '10.00')));
    await match(
      other,
      rowNamed(await api.statement(other.id), 'ELSEWHERE').id,
      payment.id,
    ).expect(200);

    const res = await api
      .send(`/reconciliation/${statement.id}/confirm-exact`)
      .send({ confirm: true })
      .expect(200);

    const result = data<{ confirmed: unknown[]; skipped: unknown[] }>(res.body);
    expect(result.confirmed).toHaveLength(0);
    expect(result.skipped).toHaveLength(1);
    expect(
      await prisma.reconciliationMatch.count({
        where: { bankTransactionId: row.id, status: 'CONFIRMED' },
      }),
    ).toBe(0);
  });
});
