// TC-PAY-09: parallel requests never exceed an amount or repeat a number.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { data, Payment } from './helpers/payment-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

describe('payments under concurrency', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let accountant: string;
  let vendorId: string;

  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post(`/api${path}`)
      .set('Authorization', accountant)
      .send(body);
  const invoice = (total: string) =>
    makeInvoice(prisma, a.id, total, { vendorId });
  const record = (amount: string) =>
    post('/payments', {
      vendorId,
      paymentDate: '2026-12-17',
      amount,
      currency: 'USD',
    });
  const pay = async (amount: string) =>
    data<Payment>((await record(amount).expect(201)).body);
  const allocate = (paymentId: string, invoiceId: string, amount: string) =>
    post(`/payments/${paymentId}/allocations`, {
      allocations: [{ invoiceId, amount }],
    });
  const activeSum = async (where: object) => {
    const sum = await prisma.paymentAllocation.aggregate({
      where: { ...where, reversedAt: null },
      _sum: { amount: true },
    });
    return sum._sum.amount?.toFixed(2) ?? '0.00';
  };

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a } = await createTwoOrgs(prisma));
    app = await createTestApp();
    // One listening server, so parallel requests do not each open their own.
    await app.listen(0);
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    ({ id: vendorId } = await makeVendor(prisma, a.id, 'Northwind'));
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('TC-PAY-09 never exceeds an invoice', async () => {
    const target = await invoice('100.00');
    const payments = [];
    for (let i = 0; i < 4; i += 1) payments.push(await pay('100.00'));

    const results = await Promise.all(
      payments.map((p) => allocate(p.id, target.id, '100.00')),
    );

    expect(results.map((r) => r.status).sort()).toEqual([200, 422, 422, 422]);
    expect(await activeSum({ invoiceId: target.id })).toBe('100.00');
    const row = await prisma.invoice.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.allocatedAmount.toFixed(2)).toBe('100.00');
  });

  it('TC-PAY-09 never exceeds a payment', async () => {
    const targets = [];
    for (let i = 0; i < 4; i += 1) targets.push(await invoice('60.00'));
    const payment = await pay('100.00');

    const results = await Promise.all(
      targets.map((t) => allocate(payment.id, t.id, '60.00')),
    );

    expect(results.map((r) => r.status).sort()).toEqual([200, 422, 422, 422]);
    expect(await activeSum({ paymentId: payment.id })).toBe('60.00');
  });

  it('numbers simultaneous payments without gaps or repeats', async () => {
    const results = await Promise.all([1, 2, 3].map(() => record('1.00')));

    const numbers = results
      .map((r) => data<Payment>(r.body).paymentNumber)
      .sort();
    expect(new Set(numbers).size).toBe(3);
    const last = Number(numbers[2].slice(4));
    expect(Number(numbers[0].slice(4))).toBe(last - 2);
  });
});
