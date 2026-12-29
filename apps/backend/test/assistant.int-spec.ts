// AI Assistant: upload, statement handling, proposals, workbook, roles, isolation.
import { INestApplication } from '@nestjs/common';
import { Role } from '@prisma/client';
import ExcelJS from 'exceljs';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp } from './helpers/app';
import { MemoryStorage } from './helpers/memory-storage';
import { csv } from './helpers/reconciliation-api';
import { createTestPrisma, truncateAll } from './helpers/test-db';
import { createTwoOrgs, loginAs, TestOrg } from './helpers/two-orgs';

const prisma = createTestPrisma();
const storage = new MemoryStorage();

const MISSING =
  'Bank statement file missing, so you need to do reconciliation manually at your end.';

interface RunBody {
  invoices: { status: string; invoiceId: string | null }[];
  invoiceIds: string[];
  statement: {
    status: string;
    statementId: string | null;
    message?: string;
  };
}
interface ResultsBody {
  allFinished: boolean;
  invoices: {
    invoiceId: string;
    finished: boolean;
    proposal: { matchClass: string; bankTransactionId: string | null } | null;
  }[];
  reconciliation: {
    available: boolean;
    message: string | null;
    debits: { id: string }[];
    unassignedDebitCount: number;
  };
}

const dataOf = <T>(res: { body: unknown }) => (res.body as { data: T }).data;
const codeOf = (res: { body: unknown }) =>
  (res.body as { error: { code: string } }).error.code;
const pdf = (text: string) => Buffer.from(`%PDF-1.7\n${text}`);

describe('assistant', () => {
  let app: INestApplication<App>;
  let a: TestOrg;
  let b: TestOrg;
  let accountantA: string;
  let approverA: string;
  let adminB: string;

  const http = () => request(app.getHttpServer());
  const start = (
    token: string,
    invoices: [string, Buffer][],
    statement?: [string, Buffer],
  ) => {
    const req = http().post('/api/assistant/runs').set('Authorization', token);
    for (const [name, body] of invoices) req.attach('files[]', body, name);
    if (statement) req.attach('statement', statement[1], statement[0]);
    return req;
  };
  const query = (ids: string[], statementId?: string | null) =>
    `invoiceIds=${ids.join(',')}${statementId ? `&statementId=${statementId}` : ''}`;
  const results = (token: string, ids: string[], statementId?: string | null) =>
    http()
      .get(`/api/assistant/results?${query(ids, statementId)}`)
      .set('Authorization', token);
  const download = async (
    token: string,
    ids: string[],
    statementId?: string | null,
  ) => {
    const res = await http()
      .get(`/api/assistant/export?${query(ids, statementId)}`)
      .set('Authorization', token)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (chunk: Buffer) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((res.body as Buffer).buffer as ArrayBuffer);
    return { workbook, headers: res.headers };
  };
  /** Marks an invoice as extracted, with the values a real extraction would set. */
  const extracted = (invoiceId: string, data: object) =>
    prisma.invoice.update({
      where: { id: invoiceId },
      data: { processingStatus: 'SUCCEEDED', ...data },
    });

  beforeAll(async () => {
    await truncateAll(prisma);
    ({ a, b } = await createTwoOrgs(prisma));
    app = await createTestApp({ storage });
    accountantA = await loginAs(app, a.users[Role.ACCOUNTANT]);
    approverA = await loginAs(app, a.users[Role.APPROVER]);
    adminB = await loginAs(app, b.users[Role.ADMIN]);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('without a statement says so, still exports, and writes audit rows', async () => {
    const res = await start(accountantA, [
      ['one.pdf', pdf('no-statement one')],
      ['bad.pdf', Buffer.from('not a pdf')],
    ]).expect(200);
    const run = dataOf<RunBody>(res);
    expect(run.invoices.map((i) => i.status)).toEqual(['STORED', 'REJECTED']);
    expect(run.invoiceIds).toHaveLength(1);
    expect(run.statement).toMatchObject({
      status: 'NOT_PROVIDED',
      statementId: null,
      message: MISSING,
    });

    const progress = dataOf<ResultsBody>(
      await results(accountantA, run.invoiceIds).expect(200),
    );
    expect(progress.allFinished).toBe(false);
    expect(progress.reconciliation).toMatchObject({
      available: false,
      message: MISSING,
    });

    const { workbook, headers } = await download(accountantA, run.invoiceIds);
    expect(headers['content-disposition']).toMatch(
      /attachment; filename="invoiceops-assistant-.*\.xlsx"/,
    );
    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      'Summary',
      'Invoices',
      'All fields',
      'Line items',
      'Validation issues',
      'Reconciliation',
    ]);
    expect(workbook.getWorksheet('Reconciliation')!.getCell('A1').value).toBe(
      MISSING,
    );

    const actions = (
      await prisma.auditLog.findMany({ where: { organizationId: a.id } })
    ).map((entry) => entry.action);
    expect(actions).toEqual(
      expect.arrayContaining(['assistant.run', 'assistant.export']),
    );
  });

  it('imports a statement the columns of which are recognised, and reuses it next time', async () => {
    const file = csv('2026-11-28,Payment INV-1001 Acme,REF1,1200.00,,USD');
    const first = dataOf<RunBody>(
      await start(
        accountantA,
        [['two.pdf', pdf('with-statement')]],
        ['bank.csv', file],
      ).expect(200),
    );
    expect(first.statement.status).toBe('IMPORTED');
    const again = dataOf<RunBody>(
      await start(
        accountantA,
        [['three.pdf', pdf('with-statement again')]],
        ['bank.csv', file],
      ).expect(200),
    );
    expect(again.statement).toMatchObject({
      status: 'ALREADY_IMPORTED',
      statementId: first.statement.statementId,
    });
    expect(
      await prisma.bankStatement.count({ where: { organizationId: a.id } }),
    ).toBe(1);
  });

  it('refuses a statement that is not CSV or whose columns are unclear, never guessing', async () => {
    const notCsv = dataOf<RunBody>(
      await start(
        accountantA,
        [['four.pdf', pdf('pdf statement')]],
        ['bank.pdf', pdf('statement')],
      ).expect(200),
    );
    expect(notCsv.statement.status).toBe('REJECTED');
    expect(notCsv.statement.message).toMatch(/CSV/);

    const unclear = dataOf<RunBody>(
      await start(
        accountantA,
        [['five.pdf', pdf('odd statement')]],
        ['odd.csv', Buffer.from('a,b,c\n1,2,3\n')],
      ).expect(200),
    );
    expect(unclear.statement.status).toBe('NEEDS_MAPPING');
    expect(unclear.statement.statementId).toBeNull();
  });

  it('proposes an exact match for an extracted invoice and lists unmatched debits in the workbook', async () => {
    const file = csv(
      '2026-12-02,Payment INV-7001 Acme Supplies,REF7,450.00,,USD',
      '2026-12-03,Office rent,REF8,900.00,,USD',
    );
    const run = dataOf<RunBody>(
      await start(
        accountantA,
        [['paid.pdf', pdf('paid invoice')]],
        ['dec.csv', file],
      ).expect(200),
    );
    const [invoiceId] = run.invoiceIds;
    await extracted(invoiceId, {
      invoiceNumber: 'INV-7001',
      invoiceDate: new Date('2026-11-25T00:00:00Z'),
      dueDate: new Date('2026-12-05T00:00:00Z'),
      currency: 'USD',
      totalAmount: '450.00',
    });
    const statementId = run.statement.statementId!;

    const progress = dataOf<ResultsBody>(
      await results(accountantA, run.invoiceIds, statementId).expect(200),
    );
    expect(progress.allFinished).toBe(true);
    expect(progress.invoices[0].proposal?.matchClass).toBe('EXACT_MATCH');
    expect(progress.reconciliation.debits).toHaveLength(1);
    expect(progress.reconciliation.unassignedDebitCount).toBe(1);

    // Proposals only: nothing was confirmed, paid, or written as a match.
    expect(await prisma.reconciliationMatch.count()).toBe(0);
    expect(await prisma.payment.count()).toBe(0);

    const { workbook } = await download(
      accountantA,
      run.invoiceIds,
      statementId,
    );
    const recon = workbook.getWorksheet('Reconciliation')!;
    expect(recon.getRow(2).getCell(6).value).toBe('Exact match');
    expect(workbook.getWorksheet('Bank debits')!.rowCount).toBe(3);
    expect(workbook.getWorksheet('Invoices')!.getRow(2).getCell(3).value).toBe(
      'INV-7001',
    );
  });

  it('lists a failed invoice with its reason and compares nothing for it', async () => {
    const run = dataOf<RunBody>(
      await start(accountantA, [['broken.pdf', pdf('broken')]]).expect(200),
    );
    const [invoiceId] = run.invoiceIds;
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { processingStatus: 'FAILED' },
    });
    await prisma.processingJob.updateMany({
      where: { invoiceId },
      data: { lastError: 'The document could not be read' },
    });
    const { workbook } = await download(accountantA, run.invoiceIds);
    const row = workbook.getWorksheet('Invoices')!.getRow(2);
    expect(row.getCell(2).value).toBe('FAILED');
    expect(row.getCell(14).value).toBe('The document could not be read');
  });

  it('keeps roles and organizations apart', async () => {
    const run = dataOf<RunBody>(
      await start(
        accountantA,
        [['iso.pdf', pdf('isolation')]],
        ['iso.csv', csv('2026-12-09,Misc,R9,10.00,,USD')],
      ).expect(200),
    );
    const { invoiceIds, statement } = run;

    // The approver may not start a run or look at bank data.
    const denied = await start(approverA, [['x.pdf', pdf('x')]]).expect(403);
    expect(codeOf(denied)).toBe('FORBIDDEN');
    await results(approverA, invoiceIds, statement.statementId).expect(403);
    await results(approverA, invoiceIds).expect(200);

    // Another organization sees neither the invoice nor the statement.
    expect(codeOf(await results(adminB, invoiceIds).expect(404))).toBe(
      'NOT_FOUND',
    );
    await http()
      .get(`/api/assistant/export?${query(invoiceIds)}`)
      .set('Authorization', adminB)
      .expect(404);
    const own = dataOf<RunBody>(
      await start(adminB, [['b.pdf', pdf('org b')]]).expect(200),
    );
    await results(adminB, own.invoiceIds, statement.statementId).expect(404);
  });

  it('takes a statement added on its own and compares earlier invoices with it', async () => {
    const first = dataOf<RunBody>(
      await start(accountantA, [['early.pdf', pdf('early invoice')]]).expect(
        200,
      ),
    );
    await extracted(first.invoiceIds[0], {
      invoiceNumber: 'INV-7100',
      invoiceDate: new Date('2026-11-25T00:00:00Z'),
      currency: 'USD',
      totalAmount: '75.00',
    });
    const later = dataOf<RunBody>(
      await start(
        accountantA,
        [],
        ['later.csv', csv('2026-12-04,Payment INV-7100,R71,75.00,,USD')],
      ).expect(200),
    );
    expect(later.invoices).toEqual([]);
    expect(later.invoiceIds).toEqual([]);
    expect(later.statement.status).toBe('IMPORTED');
    const progress = dataOf<ResultsBody>(
      await results(
        accountantA,
        first.invoiceIds,
        later.statement.statementId,
      ).expect(200),
    );
    expect(progress.invoices[0].proposal?.matchClass).toBe('EXACT_MATCH');

    // The approver may not bring a statement, with or without invoices.
    await start(
      approverA,
      [],
      ['x.csv', csv('2026-12-04,x,R,1.00,,USD')],
    ).expect(403);
  });
  it('publishes its limits and refuses more invoices than the run allows', async () => {
    const limits = dataOf<{
      maxInvoices: number;
      maxChatInvoices: number;
      maxInvoiceMb: number;
      maxStatementMb: number;
    }>(
      await http()
        .get('/api/assistant/limits')
        .set('Authorization', accountantA)
        .expect(200),
    );
    expect(limits).toEqual({
      maxInvoices: 20,
      maxChatInvoices: 50,
      maxInvoiceMb: 10,
      maxStatementMb: 5,
    });
    await http()
      .get('/api/assistant/limits')
      .set('Authorization', approverA)
      .expect(403);

    const files: [string, Buffer][] = Array.from(
      { length: limits.maxInvoices + 1 },
      (_, index) => [`many-${index}.pdf`, pdf(`many ${index}`)],
    );
    const before = await prisma.invoice.count({
      where: { organizationId: a.id },
    });
    const res = await start(accountantA, files).expect(400);
    expect(codeOf(res)).toBe('VALIDATION_FAILED');
    expect(
      (res.body as { error: { message: string } }).error.message,
    ).toContain('Up to 20 invoices');
    // Refused before anything was stored.
    expect(
      await prisma.invoice.count({ where: { organizationId: a.id } }),
    ).toBe(before);
  });

  it('validates the ids it is given', async () => {
    await http()
      .get('/api/assistant/results?invoiceIds=not-a-uuid')
      .set('Authorization', accountantA)
      .expect(400);
    await http()
      .get('/api/assistant/results')
      .set('Authorization', accountantA)
      .expect(400);
    await http()
      .post('/api/assistant/runs')
      .set('Authorization', accountantA)
      .expect(400);
  });
});
