// Bank rows typed in by hand: they join one manual statement per account and go
// through the same matching, confirmation and reversal as imported rows.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { makeVendor } from './helpers/payables';
import { codeOf, data } from './helpers/payment-api';
import { csv, reconciliationApi, Txn } from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

const ENTRY = {
  txnDate: '2026-12-10',
  direction: 'DEBIT',
  amount: '5000.00',
  currency: 'INR',
  description: 'NEFT Indigo Print Works',
  reference: 'UTR-MAN-1',
};

interface ErrorBody {
  error: {
    code: string;
    details?: { reason?: string; transactionId?: string };
  };
}
const errorOf = (body: unknown) => (body as ErrorBody).error;

interface Added {
  statementId: string;
  transaction: Txn;
}

describe('manual bank transactions', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let paymentId: string;
  const api = reconciliationApi(
    () => app,
    () => accountant,
  );

  const as = (token: string) => (path: string) =>
    request(app.getHttpServer())
      .post(`/api${path}`)
      .set('Authorization', token);
  const add = (body: object, token = accountant) =>
    as(token)('/reconciliation/transactions').send(body);
  const change = (id: string, body: object, token = accountant) =>
    request(app.getHttpServer())
      .patch(`/api/reconciliation/transactions/${id}`)
      .set('Authorization', token)
      .send(body);
  const remove = (id: string, token = accountant) =>
    request(app.getHttpServer())
      .delete(`/api/reconciliation/transactions/${id}`)
      .set('Authorization', token);
  const added = async (body: object) =>
    data<Added>((await add(body).expect(201)).body);

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage: new MemoryStorage() });
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);

    const vendor = await makeVendor(prisma, a.id, 'Indigo Print Works');
    const res = await api
      .send('/payments')
      .send({
        vendorId: vendor.id,
        paymentDate: '2026-12-10',
        amount: '5000.00',
        currency: 'INR',
        reference: 'UTR-MAN-1',
      })
      .expect(201);
    paymentId = data<{ id: string }>(res.body).id;
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  const accountLabel = 'HDFC Current';
  let first: Added;

  it('adds a row to a new manual statement for the account', async () => {
    first = await added({ ...ENTRY, accountLabel });
    expect(first.transaction).toMatchObject({
      signedAmount: '-5000.00',
      debit: '5000.00',
      credit: null,
      currency: 'INR',
      reconState: 'UNMATCHED',
      rowNumber: 1,
      creditForReview: false,
    });
    const stored = await prisma.bankStatement.findUniqueOrThrow({
      where: { id: first.statementId },
    });
    expect(stored).toMatchObject({
      source: 'MANUAL',
      accountLabel,
      fileName: `Manual entries · ${accountLabel}`,
      storageKey: null,
      sha256: null,
      columnMapping: null,
      importedRows: 1,
      currency: 'INR',
    });
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'bank.transaction_added',
          entityId: first.transaction.id,
          organizationId: a.id,
        },
      }),
    ).toBe(1);
  });

  it('puts the next row of the same account in the same statement', async () => {
    const second = await added({
      ...ENTRY,
      accountLabel,
      direction: 'CREDIT',
      amount: '250.00',
      reference: 'REFUND-1',
    });
    expect(second.statementId).toBe(first.statementId);
    expect(second.transaction).toMatchObject({
      rowNumber: 2,
      signedAmount: '250.00',
      creditForReview: true,
    });
    const statement = await api.statement(first.statementId);
    expect(statement).toMatchObject({ source: 'MANUAL', importedRows: 2 });
    expect(statement.transactions).toHaveLength(2);
  });

  it('keeps another account in a separate statement', async () => {
    const other = await added({
      ...ENTRY,
      accountLabel: 'ICICI Savings',
      reference: 'OTHER',
    });
    expect(other.statementId).not.toBe(first.statementId);
  });

  it('warns about a row that looks identical, and adds it once confirmed', async () => {
    const res = await add({ ...ENTRY, accountLabel }).expect(409);
    expect(codeOf(res.body)).toBe('CONFLICT');
    expect(errorOf(res.body).details).toMatchObject({
      reason: 'POSSIBLE_DUPLICATE',
      transactionId: first.transaction.id,
    });
    const twin = await added({ ...ENTRY, accountLabel, allowDuplicate: true });
    expect(twin.transaction.id).not.toBe(first.transaction.id);
    // A third identical row needs the confirmation again, and still fits.
    await add({ ...ENTRY, accountLabel }).expect(409);
    await added({ ...ENTRY, accountLabel, allowDuplicate: true });
    await remove(twin.transaction.id).expect(200);
  });

  it('never accepts the same bank transaction id twice', async () => {
    await added({
      ...ENTRY,
      accountLabel,
      reference: 'ID-1',
      externalTxnId: 'T1',
    });
    const res = await add({
      ...ENTRY,
      accountLabel,
      reference: 'ID-2',
      externalTxnId: 'T1',
      allowDuplicate: true,
    }).expect(409);
    expect(errorOf(res.body).details?.reason).toBe('DUPLICATE_EXTERNAL_ID');
  });

  it('refuses invalid input', async () => {
    const bad = (patch: object) =>
      add({ ...ENTRY, accountLabel, reference: 'BAD', ...patch }).expect(400);
    await bad({ txnDate: '2026-02-30' });
    await bad({ amount: '0.00' });
    await bad({ amount: '-5' });
    await bad({ amount: '1.234' });
    await bad({ direction: 'SIDEWAYS' });
    await bad({ currency: 'RUPEE' });
    await bad({ accountLabel: '   ' });
    await bad({ accountLabel: undefined });
  });

  it('keeps the feature behind bank.import and inside the organization', async () => {
    await add({ ...ENTRY, accountLabel }, approver).expect(403);
    await change(first.transaction.id, ENTRY, outsider).expect(404);
    await remove(first.transaction.id, outsider).expect(404);
    expect(
      await prisma.bankTransaction.count({ where: { organizationId: b.id } }),
    ).toBe(0);
  });

  it('matches a manual row to a payment, then locks it until the match is reversed', async () => {
    const statement = await api.run(first.statementId);
    const row = statement.transactions.find(
      (t) => t.id === first.transaction.id,
    )!;
    expect(row.matches.some((m) => m.payment.id === paymentId)).toBe(true);

    await api
      .send(`/reconciliation/${first.statementId}/match`)
      .send({ bankTransactionId: row.id, paymentId })
      .expect(200);
    const matched = (await api.statement(first.statementId)).transactions.find(
      (t) => t.id === row.id,
    )!;
    expect(matched.reconState).toBe('MATCHED');

    const locked = await change(row.id, { ...ENTRY, amount: '1.00' }).expect(
      409,
    );
    expect(codeOf(locked.body)).toBe('CONFLICT');
    await remove(row.id).expect(409);

    const confirmed = matched.matches.find((m) => m.status === 'CONFIRMED')!;
    await api
      .send(`/reconciliation/matches/${confirmed.id}/reverse`)
      .send({ reason: 'Wrong row' })
      .expect(200);

    const fixed = await change(row.id, {
      ...ENTRY,
      amount: '5000.00',
      reference: 'UTR-FIXED',
    }).expect(200);
    expect(data<Txn>(fixed.body)).toMatchObject({
      reconState: 'UNMATCHED',
      signedAmount: '-5000.00',
    });
    expect(
      await prisma.auditLog.count({
        where: { action: 'bank.transaction_updated', entityId: row.id },
      }),
    ).toBe(1);
  });

  it('drops suggestions that were scored on the old values when a row changes', async () => {
    const row = await added({
      ...ENTRY,
      accountLabel: 'Suggest Account',
      reference: 'UTR-MAN-1',
    });
    await api.run(row.statementId);
    expect(
      await prisma.reconciliationMatch.count({
        where: { bankTransactionId: row.transaction.id, status: 'SUGGESTED' },
      }),
    ).toBeGreaterThan(0);
    await change(row.transaction.id, {
      ...ENTRY,
      amount: '77.00',
      reference: 'NOTHING',
    }).expect(200);
    expect(
      await prisma.reconciliationMatch.count({
        where: { bankTransactionId: row.transaction.id },
      }),
    ).toBe(0);
  });

  it('refuses to change or delete a row that came from a CSV file', async () => {
    const statement = await api.imported(
      csv('2026-12-01,Imported row,CSV-REF,100.00,,INR'),
    );
    const { id } = await prisma.bankTransaction.findFirstOrThrow({
      where: { statementId: statement.id },
    });
    await change(id, ENTRY).expect(409);
    await remove(id).expect(409);
    expect(await prisma.bankTransaction.count({ where: { id } })).toBe(1);
  });

  it('deletes a row and updates its statement; deletes the manual statement without a file', async () => {
    const row = await added({
      ...ENTRY,
      accountLabel: 'Scratch',
      reference: 'SCRATCH',
    });
    await remove(row.transaction.id).expect(200);
    expect(
      await prisma.bankTransaction.count({ where: { id: row.transaction.id } }),
    ).toBe(0);
    expect(
      await prisma.bankStatement.findUniqueOrThrow({
        where: { id: row.statementId },
      }),
    ).toMatchObject({ importedRows: 0, rowCount: 0, currency: null });
    expect(
      await prisma.auditLog.count({
        where: {
          action: 'bank.transaction_deleted',
          entityId: row.transaction.id,
        },
      }),
    ).toBe(1);

    await request(app.getHttpServer())
      .delete(`/api/reconciliation/${row.statementId}`)
      .set('Authorization', accountant)
      .expect(200);
    expect(
      await prisma.bankStatement.count({ where: { id: row.statementId } }),
    ).toBe(0);
  });

  it('lists the manual statement among the statements with its source', async () => {
    const res = await api.get('/reconciliation').expect(200);
    const item = (
      res.body as { data: { id: string; source: string }[] }
    ).data.find((s) => s.id === first.statementId);
    expect(item?.source).toBe('MANUAL');
  });
});
