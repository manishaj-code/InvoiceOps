// Approve, reject, reopen and the review queues (TC-APP-01..08).
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { normalizeInvoiceNumber } from '../src/common/normalize/identifiers';
import { createTestApp } from './helpers/app';
import { makeVendor } from './helpers/payables';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

interface Body<T> {
  data: T;
  meta?: { total: number };
  error?: { code: string };
}
interface Decided {
  approvalStatus: string;
  reviewStatus: string;
  version: number;
  decision: { id: string; action: string; userName: string | null };
}
interface QueueRow {
  id: string;
  submittedBy: { id: string } | null;
}

describe('approval workflow', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let admin: string;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;
  let sequence = 0;

  const server = () => app.getHttpServer();
  const get = (path: string, token: string) =>
    request(server()).get(`/api${path}`).set('Authorization', token);
  const post = (path: string, token: string, body: object = {}) =>
    request(server())
      .post(`/api${path}`)
      .set('Authorization', token)
      .send(body);
  const data = <T>(body: unknown) => (body as Body<T>).data;
  const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;

  /** A submitted invoice that passes the gate; each one is unique. */
  async function submitted(
    extra: {
      reviewStatus?: 'REVIEWED' | 'NEEDS_REVIEW';
      validation?: 'VALID' | 'INVALID';
      submittedById?: string;
    } = {},
  ) {
    sequence += 1;
    const number = `AP-${sequence}`;
    const total = `${100 + sequence}.00`;
    const invoice = await prisma.invoice.create({
      data: {
        organizationId: a.id,
        vendorId,
        processingStatus: 'SUCCEEDED',
        reviewStatus: extra.reviewStatus ?? 'REVIEWED',
        submittedById: extra.submittedById ?? a.users.ACCOUNTANT.id,
        invoiceNumber: number,
        invoiceNumberNorm: normalizeInvoiceNumber(number),
        invoiceDate: new Date(Date.UTC(2026, 0, sequence)),
        currency: 'USD',
        subtotal: total,
        totalAmount: total,
      },
    });
    await prisma.invoiceField.createMany({
      data: [
        ['invoice.number', number],
        ['invoice.date', `2026-01-${String(sequence).padStart(2, '0')}`],
        ['vendor.name', 'Acme'],
        ['invoice.currency', 'USD'],
        ['amount.subtotal', total],
        ['amount.total', total],
      ].map(([fieldKey, currentValue]) => ({
        organizationId: a.id,
        invoiceId: invoice.id,
        fieldKey,
        currentValue,
        group: 'Invoice',
        source: 'MANUAL' as const,
      })),
    });
    await prisma.invoiceValidation.create({
      data: {
        organizationId: a.id,
        invoiceId: invoice.id,
        status: extra.validation ?? 'VALID',
        results: [],
      },
    });
    return invoice.id;
  }

  const invoiceRow = (id: string) =>
    prisma.invoice.findUniqueOrThrow({ where: { id } });
  const decisions = (id: string, action: 'APPROVED' | 'REJECTED') =>
    prisma.approval.count({ where: { invoiceId: id, action } });
  const audits = (entityId: string, action: string) =>
    prisma.auditLog.findMany({ where: { entityId, action } });

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    admin = await loginAs(app, a.users.ADMIN);
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);
    vendorId = (await makeVendor(prisma, a.id, 'Acme')).id;
  }, 420_000);

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('approves a submitted invoice and leaves it unpaid', async () => {
    const id = await submitted();
    const res = await post(`/invoices/${id}/approve`, approver, {
      comment: 'Checked against the PO',
    }).expect(200);

    expect(data<Decided>(res.body)).toMatchObject({
      approvalStatus: 'APPROVED',
      reviewStatus: 'REVIEWED',
      version: 2,
      decision: { action: 'APPROVED', userName: 'APPROVER alpha' },
    });
    expect(await invoiceRow(id)).toMatchObject({ paymentStatus: 'UNPAID' });
    expect(await audits(id, 'invoice.approved')).toHaveLength(1);
  });

  it('refuses an invalid or unsubmitted invoice', async () => {
    const invalid = await submitted({ validation: 'INVALID' });
    const res = await post(`/invoices/${invalid}/approve`, approver);
    expect(res.status).toBe(422);
    expect(codeOf(res.body)).toBe('VALIDATION_BLOCKS_APPROVAL');

    const open = await submitted({ reviewStatus: 'NEEDS_REVIEW' });
    await post(`/invoices/${open}/approve`, approver).expect(409);
    await post(`/invoices/${open}/reject`, approver, {
      comment: 'No',
    }).expect(409);
    expect((await invoiceRow(open)).approvalStatus).toBe('PENDING');
  });

  it('TC-DUP-07 refuses to approve a confirmed duplicate', async () => {
    const original = await submitted();
    const copy = await submitted();
    await prisma.duplicateDetection.create({
      data: {
        organizationId: a.id,
        invoiceId: copy,
        matchedInvoiceId: original,
        kind: 'EXACT_INVOICE',
        score: '1',
        reasons: [],
        decision: 'CONFIRMED_DUPLICATE',
      },
    });

    const res = await post(`/invoices/${copy}/approve`, approver);
    expect(res.status).toBe(422);
    expect(codeOf(res.body)).toBe('DUPLICATE_BLOCKS_APPROVAL');
    // The original of the pair is not held back.
    await post(`/invoices/${original}/approve`, approver).expect(200);
  });

  it('returns the first decision for a repeat, without a second row', async () => {
    const id = await submitted();
    const approve = () =>
      post(`/invoices/${id}/approve`, approver)
        .set('Idempotency-Key', `approve-${id}`)
        .expect(200);
    const first = data<Decided>((await approve()).body);
    const again = data<Decided>((await approve()).body);
    const noKey = data<Decided>(
      (await post(`/invoices/${id}/approve`, approver).expect(200)).body,
    );

    expect(again.decision.id).toBe(first.decision.id);
    expect(noKey.decision.id).toBe(first.decision.id);
    expect(await decisions(id, 'APPROVED')).toBe(1);
    expect(await audits(id, 'invoice.approved')).toHaveLength(1);

    const conflict = await post(`/invoices/${id}/reject`, approver, {
      comment: 'Changed my mind',
    });
    expect(conflict.status).toBe(409);
    const reused = await post(`/invoices/${id}/reject`, approver, {
      comment: 'Same key',
    }).set('Idempotency-Key', `approve-${id}`);
    expect(reused.status).toBe(409);
  });

  it('records one decision when two approvers act at once', async () => {
    const same = await submitted();
    const both = await Promise.all([
      post(`/invoices/${same}/approve`, approver),
      post(`/invoices/${same}/approve`, admin),
    ]);
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    expect(await decisions(same, 'APPROVED')).toBe(1);

    const split = await submitted();
    const opposed = await Promise.all([
      post(`/invoices/${split}/approve`, approver),
      post(`/invoices/${split}/reject`, admin, { comment: 'Wrong vendor' }),
    ]);
    expect(opposed.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(
      (await decisions(split, 'APPROVED')) +
        (await decisions(split, 'REJECTED')),
    ).toBe(1);
  });

  it('refuses a decision taken on an older version', async () => {
    const id = await submitted();
    const res = await post(`/invoices/${id}/approve`, approver, {
      version: 7,
    });
    expect(res.status).toBe(409);
    expect(codeOf(res.body)).toBe('CONFLICT');
  });

  it('requires a comment to reject, then allows resubmission', async () => {
    const id = await submitted();
    await post(`/invoices/${id}/reject`, approver).expect(400);
    await post(`/invoices/${id}/reject`, approver, { comment: '   ' }).expect(
      400,
    );
    const res = await post(`/invoices/${id}/reject`, approver, {
      comment: 'Quantity is wrong',
    }).expect(200);
    expect(data<Decided>(res.body)).toMatchObject({
      approvalStatus: 'REJECTED',
      reviewStatus: 'NEEDS_REVIEW',
    });
    await post(`/invoices/${id}/approve`, approver).expect(409);

    await post(`/invoices/${id}/submit`, accountant).expect(200);
    expect(await invoiceRow(id)).toMatchObject({
      approvalStatus: 'PENDING',
      reviewStatus: 'REVIEWED',
    });
    await post(`/invoices/${id}/approve`, approver).expect(200);
  });

  it('keeps a rejected invoice unpayable', async () => {
    const id = await submitted();
    await post(`/invoices/${id}/reject`, approver, { comment: 'No' }).expect(
      200,
    );
    const res = await post('/payments', accountant, {
      vendorId,
      paymentDate: '2026-02-01',
      amount: '10.00',
      currency: 'USD',
      allocations: [{ invoiceId: id, amount: '10.00' }],
    });
    expect(res.status).toBe(422);
    expect(codeOf(res.body)).toBe('INVOICE_NOT_PAYABLE');
  });

  it('allows approval only to approvers, and not of your own work', async () => {
    const id = await submitted();
    await post(`/invoices/${id}/approve`, accountant).expect(403);
    await post(`/invoices/${id}/approve`, outsider).expect(404);

    const own = await submitted({ submittedById: a.users.APPROVER.id });
    const res = await post(`/invoices/${own}/approve`, approver);
    expect(res.status).toBe(422);
    expect(codeOf(res.body)).toBe('SEGREGATION_OF_DUTIES');

    const override = await submitted({ submittedById: a.users.ADMIN.id });
    await post(`/invoices/${override}/approve`, admin).expect(200);
    const [entry] = await audits(override, 'invoice.approved');
    expect(entry.after).toMatchObject({ segregationOverride: true });
  });

  it('lets only an administrator reopen, and not once paid', async () => {
    const id = await submitted();
    const reopen = (token: string) =>
      post(`/invoices/${id}/reopen`, token, { comment: 'Wrong total' });
    await reopen(admin).expect(409);
    await post(`/invoices/${id}/approve`, approver).expect(200);
    await reopen(approver).expect(403);
    await reopen(accountant).expect(403);

    const payment = await post('/payments', accountant, {
      vendorId,
      paymentDate: '2026-02-01',
      amount: '10.00',
      currency: 'USD',
      allocations: [{ invoiceId: id, amount: '10.00' }],
    }).expect(201);
    const blocked = await reopen(admin);
    expect(blocked.status).toBe(409);
    expect((await invoiceRow(id)).approvalStatus).toBe('APPROVED');

    const paymentId = data<{ id: string }>(payment.body).id;
    const [allocation] = await prisma.paymentAllocation.findMany({
      where: { paymentId },
    });
    await post(
      `/payments/${paymentId}/allocations/${allocation.id}/reverse`,
      accountant,
      { reason: 'Reopening' },
    ).expect(200);

    const res = await reopen(admin).expect(200);
    expect(data<Decided>(res.body)).toMatchObject({
      approvalStatus: 'PENDING',
      reviewStatus: 'NEEDS_REVIEW',
    });
    expect(await audits(id, 'invoice.reopened')).toHaveLength(1);
  });

  it('serves each role its own queue and count', async () => {
    const waiting = await submitted();
    const unreviewed = await submitted({ reviewStatus: 'NEEDS_REVIEW' });
    const list = async (token: string, query = '') =>
      (await get(`/approvals?pageSize=100${query}`, token).expect(200))
        .body as Body<QueueRow[]>;
    const ids = (body: Body<QueueRow[]>) => body.data.map((row) => row.id);

    const forApprover = await list(approver);
    expect(ids(forApprover)).toContain(waiting);
    expect(ids(forApprover)).not.toContain(unreviewed);
    const forAccountant = await list(accountant);
    expect(ids(forAccountant)).toContain(unreviewed);
    expect(ids(forAccountant)).not.toContain(waiting);

    await get('/approvals?queue=accountant', approver).expect(403);
    await get('/approvals?queue=approver', accountant).expect(403);
    expect((await list(outsider)).data).toEqual([]);

    const count = async (token: string) =>
      data<{ approver: number | null; accountant: number | null }>(
        (await get('/approvals/count', token).expect(200)).body,
      );
    const approverTotal = forApprover.meta!.total;
    const accountantTotal = forAccountant.meta!.total;
    expect(await count(approver)).toMatchObject({
      approver: approverTotal,
      accountant: null,
    });
    expect(await count(admin)).toMatchObject({
      approver: approverTotal,
      accountant: accountantTotal,
      total: approverTotal + accountantTotal,
    });
    expect(await count(outsider)).toMatchObject({ total: 0 });
  });
});
