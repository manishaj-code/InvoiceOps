// Vendor records, totals, suggestions, linking and merging.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { gstinCheckCharacter } from '../src/validation/gstin';
import { createTestApp } from './helpers/app';
import { makeInvoice, makeVendor } from './helpers/payables';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

const BODY = '27AAPFU0939F1Z';
const GSTIN = `${BODY}${gstinCheckCharacter(BODY)}`;

interface Vendor {
  id: string;
  name: string;
  isActive: boolean;
  mergedIntoId: string | null;
  invoiceCount: number;
  totals: object[];
}
interface Body<T> {
  data: T;
  error?: { code: string };
}

const data = <T>(body: unknown) => (body as Body<T>).data;
const codeOf = (body: unknown) => (body as Body<unknown>).error?.code;

describe('vendors', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let admin: string;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let vendorId: string;

  const server = () => app.getHttpServer();
  const send = (
    method: 'post' | 'patch',
    path: string,
    body: object,
    token = accountant,
  ) =>
    request(server())
      [method](`/api${path}`)
      .set('Authorization', token)
      .send(body);
  const get = (path: string, token = accountant) =>
    request(server()).get(`/api${path}`).set('Authorization', token);
  const audits = (action: string, entityId: string) =>
    prisma.auditLog.count({ where: { action, entityId } });

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp();
    admin = await loginAs(app, a.users.ADMIN);
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('creates a vendor, checking the GSTIN and refusing a second one', async () => {
    const wrong = `${BODY}${GSTIN.endsWith('A') ? 'B' : 'A'}`;
    await send('post', '/vendors', { name: 'X', gstin: wrong }).expect(400);
    await send('post', '/vendors', { name: '  ' }).expect(400);
    await send('post', '/vendors', { name: 'X' }, approver).expect(403);

    const res = await send('post', '/vendors', {
      name: 'Bharat Supplies Pvt Ltd',
      gstin: GSTIN.toLowerCase(),
      currency: 'INR',
      email: '',
    }).expect(201);
    ({ id: vendorId } = data<Vendor>(res.body));
    expect(data(res.body)).toMatchObject({ gstin: GSTIN, email: null });
    expect(await audits('vendor.create', vendorId)).toBe(1);

    const again = await send('post', '/vendors', {
      name: 'Copy',
      gstin: GSTIN,
    }).expect(409);
    expect(codeOf(again.body)).toBe('CONFLICT');
  });

  it('edits a vendor and records before and after', async () => {
    await send('patch', `/vendors/${vendorId}`, { phone: '123' }).expect(200);
    await send('patch', `/vendors/${vendorId}`, { name: null }).expect(400);
    await send('patch', `/vendors/${vendorId}`, { phone: '123' }).expect(200);

    expect(await audits('vendor.update', vendorId)).toBe(1);
  });

  it('suggests by GSTIN or name, leaving similar names to a person', async () => {
    const exact = await get(`/vendors/suggest?gstin=${GSTIN}`).expect(200);
    expect(data<{ exact: Vendor }>(exact.body).exact.id).toBe(vendorId);

    const near = await get('/vendors/suggest?name=Bharat+Suppliers').expect(
      200,
    );
    const result = data<{ exact: null; similar: Vendor[] }>(near.body);
    expect(result.exact).toBeNull();
    expect(result.similar.map((v) => v.id)).toEqual([vendorId]);
  });

  it('totals one vendor per currency without mixing them', async () => {
    const vendor = await makeVendor(prisma, a.id, 'Totals Co');
    const own = { vendorId: vendor.id };
    await makeInvoice(prisma, a.id, '100.00', {
      ...own,
      paymentStatus: 'PARTIALLY_PAID',
      allocatedAmount: '30.00',
    });
    await makeInvoice(prisma, a.id, '50.00', {
      ...own,
      approvalStatus: 'PENDING',
    });
    await makeInvoice(prisma, a.id, '999.00', {
      ...own,
      approvalStatus: 'REJECTED',
    });
    await makeInvoice(prisma, a.id, '500.00', { ...own, currency: 'INR' });

    const res = await get(`/vendors/${vendor.id}`, approver).expect(200);
    const detail = data<Vendor>(res.body);
    expect(detail.invoiceCount).toBe(3);
    expect(detail.totals).toEqual(
      expect.arrayContaining([
        {
          currency: 'USD',
          invoiced: '150.00',
          paid: '30.00',
          outstanding: '70.00',
        },
        {
          currency: 'INR',
          invoiced: '500.00',
          paid: '0.00',
          outstanding: '500.00',
        },
      ]),
    );
    const invoices = await get(`/vendors/${vendor.id}/invoices`).expect(200);
    expect(data<object[]>(invoices.body)).toHaveLength(4);
    await get(`/vendors/${vendor.id}/payments`, approver).expect(403);
    await get(`/vendors/${vendor.id}/payments`).expect(200);
  });

  it('links an invoice to a vendor, but never an approved one', async () => {
    const open = await makeInvoice(prisma, a.id, '10.00', {
      approvalStatus: 'PENDING',
    });
    const path = `/invoices/${open.id}/vendor`;

    await send('post', path, { vendorId }, approver).expect(403);
    await send('post', path, { vendorId }, outsider).expect(404);
    await send('post', path, { vendorId }).expect(200);

    const row = await prisma.invoice.findUniqueOrThrow({
      where: { id: open.id },
    });
    expect(row).toMatchObject({
      vendorId,
      reviewStatus: 'NEEDS_REVIEW',
      version: open.version + 1,
    });
    expect(await audits('invoice.vendor_linked', open.id)).toBe(1);
    expect(
      await prisma.invoiceValidation.count({ where: { invoiceId: open.id } }),
    ).toBe(1);

    const locked = await makeInvoice(prisma, a.id, '10.00');
    const res = await send('post', `/invoices/${locked.id}/vendor`, {
      vendorId,
    }).expect(422);
    expect(codeOf(res.body)).toBe('INVOICE_LOCKED');
  });

  it('merges only on confirmation, moving history and finding duplicates', async () => {
    const source = await makeVendor(prisma, a.id, 'Acme Old');
    const target = await makeVendor(prisma, a.id, 'Acme');
    const shared = {
      approvalStatus: 'PENDING' as const,
      invoiceNumber: 'AC-9',
      invoiceNumberNorm: 'AC9',
      invoiceDate: new Date('2026-11-01T00:00:00Z'),
    };
    const moved = await makeInvoice(prisma, a.id, '75.00', {
      ...shared,
      vendorId: source.id,
    });
    await makeInvoice(prisma, a.id, '75.00', {
      ...shared,
      vendorId: target.id,
    });
    const payment = await prisma.payment.create({
      data: {
        organizationId: a.id,
        paymentNumber: 'PAY-900001',
        vendorId: source.id,
        paymentDate: new Date('2026-12-01T00:00:00Z'),
        amount: '10.00',
        currency: 'USD',
        createdById: a.users.ADMIN.id,
      },
    });
    const path = `/vendors/${source.id}/merge`;
    const body = { intoId: target.id, confirm: true };

    await send('post', path, body).expect(403);
    await send('post', path, { intoId: target.id }, admin).expect(400);
    await send('post', path, { ...body, intoId: source.id }, admin).expect(400);
    await send('post', path, body, outsider).expect(404);

    const res = await send('post', path, body, admin).expect(200);
    expect(data(res.body)).toMatchObject({
      movedInvoices: 1,
      movedPayments: 1,
      checksRefreshed: true,
    });
    const invoice = await prisma.invoice.findUniqueOrThrow({
      where: { id: moved.id },
    });
    expect(invoice.vendorId).toBe(target.id);
    expect(
      (await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }))
        .vendorId,
    ).toBe(target.id);
    expect(
      await prisma.vendor.findUniqueOrThrow({ where: { id: source.id } }),
    ).toMatchObject({ mergedIntoId: target.id, isActive: false });
    expect(
      await prisma.duplicateDetection.count({
        where: { organizationId: a.id },
      }),
    ).toBeGreaterThan(0);
    expect(await audits('vendor.merge', source.id)).toBe(1);

    await send('post', path, body, admin).expect(409);
    await send('patch', `/vendors/${source.id}`, { phone: '1' }).expect(409);
  });

  it('deactivates for administrators only and hides it from new links', async () => {
    const path = `/vendors/${vendorId}/deactivate`;
    await send('post', path, {}).expect(403);
    await send('post', path, {}, admin).expect(200);
    await send('post', path, {}, admin).expect(200);
    expect(await audits('vendor.deactivate', vendorId)).toBe(1);

    const active = await get('/vendors?pageSize=100').expect(200);
    expect(data<Vendor[]>(active.body).map((v) => v.id)).not.toContain(
      vendorId,
    );
    const inactive = await get('/vendors?state=INACTIVE&q=bharat').expect(200);
    expect(data<Vendor[]>(inactive.body).map((v) => v.id)).toEqual([vendorId]);

    const open = await makeInvoice(prisma, a.id, '1.00', {
      approvalStatus: 'PENDING',
    });
    await send('post', `/invoices/${open.id}/vendor`, { vendorId }).expect(409);
  });

  it('shows nothing of one organization to another', async () => {
    const listed = await get('/vendors?state=ALL', outsider).expect(200);
    expect(data<Vendor[]>(listed.body)).toEqual([]);
    await get(`/vendors/${vendorId}`, outsider).expect(404);
    await get(`/vendors/${vendorId}/invoices`, outsider).expect(404);
    await send('patch', `/vendors/${vendorId}`, { name: 'Z' }, outsider).expect(
      404,
    );
    await send('post', `/vendors/${vendorId}/deactivate`, {}, outsider).expect(
      404,
    );
    expect(await prisma.vendor.count({ where: { organizationId: b.id } })).toBe(
      0,
    );
  });
});
