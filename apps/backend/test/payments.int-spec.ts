// TC-PAY-01..10 (docs/23) through the real app and test database.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { codeOf, data, Payment } from './helpers/payment-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

describe('payments', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let admin: string;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;

  const server = () => app.getHttpServer();
  const post = (
    path: string,
    body: object,
    token = accountant,
    key?: string,
  ) => {
    const req = request(server())
      .post(`/api${path}`)
      .set('Authorization', token);
    if (key) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const get = (path: string, token = accountant) =>
    request(server()).get(`/api${path}`).set('Authorization', token);

  const invoice = (total: string, extra: object = {}) =>
    makeInvoice(prisma, a.id, total, { vendorId, ...extra });
  const body = (amount: string, extra: object = {}) => ({
    vendorId,
    paymentDate: '2026-12-17',
    amount,
    currency: 'USD',
    ...extra,
  });
  const pay = async (amount: string, extra: object = {}) =>
    data<Payment>(
      (await post('/payments', body(amount, extra)).expect(201)).body,
    );
  const allocate = (
    paymentId: string,
    items: [string, string][],
    extra: object = {},
    key?: string,
  ) =>
    post(
      `/payments/${paymentId}/allocations`,
      {
        allocations: items.map(([invoiceId, amount]) => ({
          invoiceId,
          amount,
        })),
        ...extra,
      },
      accountant,
      key,
    );
  const state = async (id: string) => {
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    return {
      paymentStatus: row.paymentStatus,
      approvalStatus: row.approvalStatus,
      allocated: row.allocatedAmount.toFixed(2),
    };
  };
  const activeSum = async (where: object) => {
    const sum = await prisma.paymentAllocation.aggregate({
      where: { ...where, reversedAt: null },
      _sum: { amount: true },
    });
    return sum._sum.amount?.toFixed(2) ?? '0.00';
  };

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    admin = await loginAs(app, a.users.ADMIN);
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);
    ({ id: vendorId } = await makeVendor(prisma, a.id, 'Northwind'));
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('TC-PAY-01 settles an invoice in full without touching approval', async () => {
    const target = await invoice('1000.00');
    const payment = await pay('1000.00', {
      allocations: [{ invoiceId: target.id, amount: '1000.00' }],
    });

    expect(payment.paymentNumber).toBe('PAY-000001');
    expect(payment.unallocatedAmount).toBe('0.00');
    expect(await state(target.id)).toEqual({
      paymentStatus: 'PAID',
      approvalStatus: 'APPROVED',
      allocated: '1000.00',
    });
    const actions = payment.activity.map((entry) => entry.action);
    expect(actions.sort()).toEqual(['allocation.create', 'payment.create']);
  });

  it('TC-PAY-02/03 settles with two payments, showing the balance between', async () => {
    const target = await invoice('1000.00');
    const first = await pay('400.00');
    await allocate(first.id, [[target.id, '400.00']]).expect(200);

    expect((await state(target.id)).paymentStatus).toBe('PARTIALLY_PAID');
    const summary = data<{ outstanding: string; payable: boolean }>(
      (await get(`/invoices/${target.id}/payments`).expect(200)).body,
    );
    expect(summary).toMatchObject({ outstanding: '600.00', payable: true });

    const second = await pay('600.00');
    await allocate(second.id, [[target.id, '600.00']]).expect(200);
    expect(await state(target.id)).toMatchObject({
      paymentStatus: 'PAID',
      allocated: '1000.00',
    });
  });

  it('TC-PAY-04 splits one payment over two invoices, to the cent', async () => {
    const one = await invoice('0.10');
    const two = await invoice('0.20');
    const payment = await pay('0.30');
    const res = await allocate(payment.id, [
      [one.id, '0.10'],
      [two.id, '0.20'],
    ]).expect(200);

    expect(data<Payment>(res.body).unallocatedAmount).toBe('0.00');
    expect((await state(one.id)).paymentStatus).toBe('PAID');
    expect((await state(two.id)).paymentStatus).toBe('PAID');
  });

  it('TC-PAY-05/06 refuses a surplus unless it is allowed with a reason', async () => {
    const target = await invoice('100.00');
    const payment = await pay('150.00');

    const refused = await allocate(payment.id, [[target.id, '120.00']]).expect(
      422,
    );
    expect(codeOf(refused.body)).toBe('ALLOCATION_EXCEEDS_OUTSTANDING');
    await allocate(payment.id, [[target.id, '120.00']], {
      allowOverpayment: true,
    }).expect(400);
    const over = await allocate(payment.id, [[target.id, '200.00']], {
      allowOverpayment: true,
      reason: 'too much',
    }).expect(422);
    expect(codeOf(over.body)).toBe('ALLOCATION_EXCEEDS_PAYMENT');

    const res = await allocate(payment.id, [[target.id, '120.00']], {
      allowOverpayment: true,
      reason: 'Vendor asked to carry the difference',
    }).expect(200);
    expect(
      data<Payment>(res.body).allocations.map((row) => [
        row.amount,
        row.isOverpaymentCredit,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ['100.00', false],
        ['20.00', true],
      ]),
    );
    expect(await state(target.id)).toMatchObject({
      paymentStatus: 'OVERPAID',
      allocated: '120.00',
    });
  });

  it('TC-PAY-07 lists an unallocated payment', async () => {
    const payment = await pay('55.00', { reference: 'ADVANCE-1' });

    const res = await get(
      '/payments?allocation=UNALLOCATED&q=advance-1',
    ).expect(200);
    const rows = data<Payment[]>(res.body);
    expect(rows.map((row) => row.id)).toEqual([payment.id]);
    expect(rows[0].unallocatedAmount).toBe('55.00');

    const allocated = await get(
      '/payments?allocation=ALLOCATED&pageSize=100',
    ).expect(200);
    expect(data<Payment[]>(allocated.body).map((row) => row.id)).not.toContain(
      payment.id,
    );
  });

  it('TC-PAY-08 refuses another currency, vendor or unapproved invoice', async () => {
    const payment = await pay('500.00');
    const other = await makeVendor(prisma, a.id, 'Contoso');
    const cases: [Promise<{ id: string }>, string][] = [
      [invoice('10.00', { currency: 'INR' }), 'CURRENCY_MISMATCH'],
      [invoice('10.00', { approvalStatus: 'PENDING' }), 'INVOICE_NOT_PAYABLE'],
      [invoice('10.00', { approvalStatus: 'REJECTED' }), 'INVOICE_NOT_PAYABLE'],
      [invoice('10.00', { vendorId: other.id }), 'INVOICE_NOT_PAYABLE'],
    ];
    for (const [pending, code] of cases) {
      const { id } = await pending;
      const res = await allocate(payment.id, [[id, '10.00']]).expect(422);
      expect(codeOf(res.body)).toBe(code);
    }
    expect(await activeSum({ paymentId: payment.id })).toBe('0.00');
  });

  it('records nothing when one allocation of a new payment fails', async () => {
    const good = await invoice('10.00');
    const unapproved = await invoice('10.00', { approvalStatus: 'PENDING' });
    const before = await prisma.payment.count();

    await post(
      '/payments',
      body('20.00', {
        allocations: [
          { invoiceId: good.id, amount: '10.00' },
          { invoiceId: unapproved.id, amount: '10.00' },
        ],
      }),
    ).expect(422);

    expect(await prisma.payment.count()).toBe(before);
    expect((await state(good.id)).allocated).toBe('0.00');
  });

  it('returns the first result when a request is repeated with its key', async () => {
    const target = await invoice('100.00');
    const send = () =>
      post(
        '/payments',
        body('100.00', {
          allocations: [{ invoiceId: target.id, amount: '40.00' }],
        }),
        accountant,
        'create-key-0001',
      );
    const first = data<Payment>((await send().expect(201)).body);
    const second = data<Payment>((await send().expect(201)).body);
    expect(second.id).toBe(first.id);
    await post(
      '/payments',
      body('99.00'),
      accountant,
      'create-key-0001',
    ).expect(409);

    const more = () =>
      allocate(first.id, [[target.id, '30.00']], {}, 'alloc-key-0001');
    await more().expect(200);
    await more().expect(200);
    await allocate(
      first.id,
      [[target.id, '31.00']],
      {},
      'alloc-key-0001',
    ).expect(409);
    expect((await state(target.id)).allocated).toBe('70.00');
  });

  it('TC-PAY-10 recalculates on reversal, then allows a void', async () => {
    const target = await invoice('100.00');
    const payment = await pay('100.00', {
      allocations: [{ invoiceId: target.id, amount: '100.00' }],
    });
    const [allocation] = payment.allocations;
    const reverse = () =>
      post(`/payments/${payment.id}/allocations/${allocation.id}/reverse`, {
        reason: 'Wrong invoice',
      });
    const voidIt = () =>
      post(`/payments/${payment.id}/void`, { reason: 'Entered twice' });

    await voidIt().expect(409);
    await post(
      `/payments/${payment.id}/allocations/${allocation.id}/reverse`,
      {},
    ).expect(400);
    const reversed = data<Payment>((await reverse().expect(200)).body);
    expect(reversed.unallocatedAmount).toBe('100.00');
    expect(reversed.allocations[0].reversedAt).not.toBeNull();
    expect(await state(target.id)).toEqual({
      paymentStatus: 'UNPAID',
      approvalStatus: 'APPROVED',
      allocated: '0.00',
    });
    await reverse().expect(409);

    const voided = data<Payment>((await voidIt().expect(200)).body);
    expect(voided).toMatchObject({
      status: 'VOID',
      unallocatedAmount: '0.00',
    });
    await allocate(payment.id, [[target.id, '1.00']]).expect(409);
  });

  it('lets only an administrator undo another person’s or an older entry', async () => {
    const payment = await pay('5.00');
    await prisma.payment.update({
      where: { id: payment.id },
      data: { createdAt: new Date('2026-01-01T00:00:00Z') },
    });
    const path = `/payments/${payment.id}/void`;

    await post(path, { reason: 'Old entry' }).expect(403);
    await post(path, { reason: 'Old entry' }, admin).expect(200);
  });

  it('applies an administrator adjustment to the outstanding amount', async () => {
    const target = await invoice('100.00');
    const path = `/invoices/${target.id}/adjustments`;
    const credit = { amount: '25.00', reason: 'Credit note CN-1' };

    await post(path, credit).expect(403);
    await post(path, { ...credit, amount: '101.00' }, admin).expect(422);
    await post(path, { ...credit, amount: '0' }, admin).expect(400);
    const res = await post(path, credit, admin).expect(201);
    expect(data(res.body)).toMatchObject({
      adjusted: '25.00',
      outstanding: '75.00',
      paymentStatus: 'PARTIALLY_PAID',
    });

    await pay('75.00', {
      allocations: [{ invoiceId: target.id, amount: '75.00' }],
    });
    expect((await state(target.id)).paymentStatus).toBe('PAID');
    expect(
      await prisma.auditLog.count({
        where: { action: 'adjustment.create', entityId: target.id },
      }),
    ).toBe(1);
  });

  it('denies the approver and hides everything from another organization', async () => {
    const target = await invoice('100.00');
    const payment = await pay('100.00');

    await get('/payments', approver).expect(403);
    await get(`/invoices/${target.id}/payments`, approver).expect(403);
    await post('/payments', body('1.00'), approver).expect(403);

    await get(`/payments/${payment.id}`, outsider).expect(404);
    await get(`/invoices/${target.id}/payments`, outsider).expect(404);
    await post('/payments', body('1.00'), outsider).expect(404);
    await post(
      `/payments/${payment.id}/allocations`,
      { allocations: [{ invoiceId: target.id, amount: '1.00' }] },
      outsider,
    ).expect(404);
    await post(
      `/payments/${payment.id}/void`,
      { reason: 'x' },
      outsider,
    ).expect(404);
    const listed = await get('/payments', outsider).expect(200);
    expect(data<Payment[]>(listed.body)).toEqual([]);

    // An invoice of another organization cannot be named in an allocation.
    const foreign = await makeInvoice(prisma, b.id, '10.00');
    await allocate(payment.id, [[foreign.id, '10.00']]).expect(404);
  });

  it('keeps every cached amount equal to the allocation rows', async () => {
    const invoices = await prisma.invoice.findMany({
      where: { organizationId: a.id },
    });
    for (const row of invoices) {
      expect(row.allocatedAmount.toFixed(2)).toBe(
        await activeSum({ invoiceId: row.id }),
      );
    }
    expect(invoices.length).toBeGreaterThan(10);
  });
});
