// Statement import and matching run: TC-REC-01..06, 10..12 (docs/23) with the
// demo CSV, through the real app and test database.
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PAYMENTS } from '../../../database/seed/banking';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { makeVendor } from './helpers/payables';
import { codeOf, data } from './helpers/payment-api';
import {
  csv,
  DEMO_CSV,
  reconciliationApi,
  rowNamed,
  SPLIT_MAPPING,
  Statement,
} from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();

const VENDOR_NAMES: Record<string, string> = {
  indigo: 'Indigo Print Works',
  northwind: 'Northwind Facility Care',
  harbor: 'Harbor Cloud Services',
  saffron: 'Saffron Tech Solutions',
};

describe('bank statement import and matching', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountant: string;
  let approver: string;
  let outsider: string;
  let statementId: string;
  const storage = new MemoryStorage();
  const api = reconciliationApi(
    () => app,
    () => accountant,
  );

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage });
    accountant = await loginAs(app, a.users.ACCOUNTANT);
    approver = await loginAs(app, a.users.APPROVER);
    outsider = await loginAs(app, b.users.ADMIN);

    // The demo CSV pays P5–P8 of the seed data.
    const vendors = new Map<string, string>();
    for (const [key, name] of Object.entries(VENDOR_NAMES)) {
      vendors.set(key, (await makeVendor(prisma, a.id, name)).id);
    }
    for (const payment of PAYMENTS.slice(4, 8)) {
      const usd = ['northwind', 'harbor'].includes(payment.vendor);
      await api
        .send('/payments')
        .send({
          vendorId: vendors.get(payment.vendor),
          paymentDate: payment.date,
          amount: payment.amount,
          currency: usd ? 'USD' : 'INR',
          reference: payment.reference,
        })
        .expect(201);
    }
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('previews a file and suggests the mapping without storing anything', async () => {
    const res = await api
      .send('/reconciliation/preview')
      .attach('file', DEMO_CSV, 'demo.csv')
      .expect(200);
    expect(data(res.body)).toMatchObject({
      rowCount: 6,
      validRows: 6,
      errorCount: 0,
      suggestedMapping: { debit: 'Debit', dateFormat: 'YYYY-MM-DD' },
      alreadyImportedStatementId: null,
    });
    expect(await prisma.bankStatement.count()).toBe(0);
  });

  it('TC-REC-12 imports debit and credit columns as signed amounts', async () => {
    const statement = await api.imported(DEMO_CSV);
    statementId = statement.id;
    expect(statement).toMatchObject({ importedRows: 6, skippedRows: 0 });
    const rows = await prisma.bankTransaction.findMany({
      orderBy: { rowNumber: 'asc' },
    });
    expect(rows.map((row) => row.signedAmount.toFixed(2))).toEqual([
      '-10620.00',
      '-1000.00',
      '-350.00',
      '-50500.00',
      '-18.40',
      '2500.00',
    ]);
    const stored = await prisma.bankStatement.findFirstOrThrow();
    expect(stored.storageKey).toContain(`org/${a.id}/bank/`);
    expect(
      await prisma.auditLog.count({ where: { action: 'bank.import' } }),
    ).toBe(1);
  });

  it('TC-REC-01..05, 11 classifies the demo rows', async () => {
    const statement = await api.run(statementId);
    process.stdout.write(
      `Demo CSV class distribution: ${JSON.stringify(statement.summary.byClass)}, credits for review: ${statement.summary.creditsForReview}\n`,
    );
    const top = (text: string) =>
      rowNamed(statement, text).matches[0]?.matchClass;
    expect(top('INDIGO')).toBe('EXACT_MATCH');
    expect(top('NORTHWIND')).toBe('PROBABLE_MATCH');
    expect(top('HARBOR')).toBe('PARTIAL_MATCH');
    expect(top('SAFFRON')).toBe('AMOUNT_MISMATCH');
    expect(rowNamed(statement, 'CAFE')).toMatchObject({
      reconState: 'UNMATCHED',
      matches: [],
    });
    expect(rowNamed(statement, 'INCOMING')).toMatchObject({
      creditForReview: true,
      matches: [],
    });
    expect(statement.summary).toMatchObject({
      creditsForReview: 1,
      byState: { SUGGESTED: 4, UNMATCHED: 2, MATCHED: 0 },
    });
  });

  it('a second run replaces suggestions and is audited', async () => {
    await api.run(statementId);
    expect(
      await prisma.reconciliationMatch.count({
        where: { status: 'SUGGESTED' },
      }),
    ).toBe(4);
    expect(
      await prisma.auditLog.count({ where: { action: 'match.suggested' } }),
    ).toBe(2);
  });

  it('filters transactions by class and state', async () => {
    const res = await api
      .get(`/reconciliation/${statementId}?matchClass=PARTIAL_MATCH`)
      .expect(200);
    const statement = data<Statement>(res.body);
    expect(statement.transactions).toHaveLength(1);
    const unmatched = await api
      .get(`/reconciliation/${statementId}?state=UNMATCHED`)
      .expect(200);
    expect(data<Statement>(unmatched.body).transactions).toHaveLength(2);
  });

  it('TC-REC-06 flags the same debit appearing twice', async () => {
    const row = '2026-11-25,NEFT INDIGO AGAIN,NEFT-DEMO-1005,10620.00,,INR';
    const statement = await api.imported(csv(row, row));
    expect(statement.importedRows).toBe(2);
    const after = await api.run(statement.id);
    expect(after.transactions.map((t) => t.matches[0].matchClass)).toEqual([
      'EXACT_MATCH',
      'POSSIBLE_DUPLICATE_PAYMENT',
    ]);
  });

  it('TC-REC-10 refuses the same file and skips rows already held', async () => {
    const again = await api.upload(DEMO_CSV, {}).expect(409);
    expect(codeOf(again.body)).toBe('IMPORT_DUPLICATE_FILE');

    const overlapping = await api.imported(
      csv(
        '2026-11-25,NEFT INDIGO PRINT WORKS,NEFT-DEMO-1005,10620.00,,INR',
        '2026-12-12,NEW CHARGE,,5.00,,USD',
      ),
    );
    expect(overlapping).toMatchObject({ importedRows: 1, skippedRows: 1 });
  });

  it('deduplicates by bank transaction id and reports unreadable rows', async () => {
    const mapping = { ...SPLIT_MAPPING, externalTxnId: 'Id' };
    const file = (...rows: string[]) =>
      Buffer.from(
        ['Date,Description,Reference,Debit,Credit,Currency,Id', ...rows].join(
          '\n',
        ),
      );
    await api
      .upload(file('2026-12-01,A,,1.00,,USD,X-1'), { mapping })
      .expect(201);
    const res = await api
      .upload(
        file(
          '2026-12-02,B,,2.00,,USD,X-1',
          '31/12/2026,C,,2.00,,USD,X-2',
          '2026-12-03,D,,3.00,,USD,X-3',
        ),
        { mapping },
      )
      .expect(201);
    expect(data(res.body)).toMatchObject({
      importedRows: 1,
      skippedRows: 2,
      skipped: [{ rowNumber: 1 }, { rowNumber: 2 }],
    });
  });

  it('refuses a bad file or mapping and a role without the right', async () => {
    const wrongType = await api
      .upload(DEMO_CSV, { name: 'statement.xlsx' })
      .expect(415);
    expect(codeOf(wrongType.body)).toBe('UNSUPPORTED_MEDIA_TYPE');
    await api.upload(DEMO_CSV, { mapping: { date: 'Date' } }).expect(400);
    await api.upload(Buffer.alloc(5 * 1024 * 1024 + 1, 'a'), {}).expect(413);
    await api.upload(DEMO_CSV, { as: approver }).expect(403);
    await api.get('/reconciliation', approver).expect(403);
  });

  it('deletes a statement without a confirmed match, and only then', async () => {
    const remove = (id: string, as = accountant) =>
      request(app.getHttpServer())
        .delete(`/api/reconciliation/${id}`)
        .set('Authorization', as);
    const before = await prisma.bankTransaction.count();
    const statement = await api.imported(
      csv('2026-11-30,SAFFRON DELETE TEST,NEFT-DEMO-1008,50000.00,,INR'),
    );
    const suggested = await api.run(statement.id);
    const match = suggested.transactions[0].matches[0];
    expect(match.matchClass).toBe('EXACT_MATCH');

    // A confirmed match is a decision: the statement stays until it is reversed.
    await api
      .send(`/reconciliation/${statement.id}/match`)
      .send({
        bankTransactionId: suggested.transactions[0].id,
        paymentId: match.payment.id,
      })
      .expect(200);
    const blocked = await remove(statement.id).expect(409);
    expect(codeOf(blocked.body)).toBe('CONFLICT');
    expect(
      await prisma.bankStatement.count({ where: { id: statement.id } }),
    ).toBe(1);

    const confirmed = await prisma.reconciliationMatch.findFirstOrThrow({
      where: {
        status: 'CONFIRMED',
        bankTransaction: { statementId: statement.id },
      },
    });
    await api
      .send(`/reconciliation/matches/${confirmed.id}/reverse`)
      .send({ reason: 'Wrong row' })
      .expect(200);

    // Other roles and other organizations cannot delete it.
    await remove(statement.id, approver).expect(403);
    await remove(statement.id, outsider).expect(404);

    const stored = await prisma.bankStatement.findFirstOrThrow({
      where: { id: statement.id },
    });
    expect(storage.objects.has(stored.storageKey!)).toBe(true);
    const res = await remove(statement.id).expect(200);
    expect(data(res.body)).toEqual({
      statementId: statement.id,
      deletedRows: 1,
    });

    expect(
      await prisma.bankStatement.count({ where: { id: statement.id } }),
    ).toBe(0);
    expect(await prisma.bankTransaction.count()).toBe(before);
    expect(
      await prisma.reconciliationMatch.count({
        where: { bankTransactionId: suggested.transactions[0].id },
      }),
    ).toBe(0);
    expect(storage.objects.has(stored.storageKey!)).toBe(false);
    expect(
      await prisma.auditLog.count({
        where: { action: 'bank.statement_deleted', entityId: statement.id },
      }),
    ).toBe(1);
    await remove(statement.id).expect(404);

    // The same file can be imported again afterwards.
    await api
      .upload(
        csv('2026-11-30,SAFFRON DELETE TEST,NEFT-DEMO-1008,50000.00,,INR'),
        {},
      )
      .expect(201);
  });

  it('keeps statements inside their organization', async () => {
    await api.get(`/reconciliation/${statementId}`, outsider).expect(404);
    await api.send(`/reconciliation/${statementId}/run`, outsider).expect(404);
    const list = await api.get('/reconciliation', outsider).expect(200);
    expect(data<unknown[]>(list.body)).toEqual([]);
    // The same file is new to another organization.
    await api.upload(DEMO_CSV, { as: outsider }).expect(201);
    expect(
      await prisma.bankStatement.count({ where: { organizationId: b.id } }),
    ).toBe(1);
  });
});
