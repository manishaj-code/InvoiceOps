// Proves the hand-written SQL in the init migration, against the test database.
import { createTestPrisma, testSchema, truncateAll } from './helpers/test-db';

const prisma = createTestPrisma();

describe('database constraints', () => {
  let organizationId: string;
  let userId: string;
  let statementId: string;
  let paymentId: string;
  let invoiceId: string;

  beforeAll(async () => {
    await truncateAll(prisma);
    organizationId = (
      await prisma.organization.create({
        data: { name: 'Constraint test org' },
      })
    ).id;
    userId = (
      await prisma.user.create({
        data: { email: 'c@test.invalid', name: 'C', passwordHash: 'x' },
      })
    ).id;
    statementId = (
      await prisma.bankStatement.create({
        data: {
          organizationId,
          fileName: 'a.csv',
          storageKey: 'a',
          sha256: 'a',
          columnMapping: {},
          importedById: userId,
        },
      })
    ).id;
    paymentId = (
      await prisma.payment.create({
        data: {
          organizationId,
          paymentNumber: 'P-1',
          paymentDate: new Date('2026-01-01'),
          amount: '100.00',
          currency: 'USD',
          createdById: userId,
        },
      })
    ).id;
    invoiceId = (await prisma.invoice.create({ data: { organizationId } })).id;
  });

  afterAll(async () => {
    await truncateAll(prisma);
    await prisma.$disconnect();
  });

  let rowNumber = 0;
  function createTxn(extra: {
    externalTxnId?: string;
    debit?: string;
    credit?: string;
    signedAmount: string;
  }) {
    rowNumber += 1;
    return prisma.bankTransaction.create({
      data: {
        organizationId,
        statementId,
        rowNumber,
        rowFingerprint: `fp-${rowNumber}`,
        txnDate: new Date('2026-01-01'),
        currency: 'USD',
        rawRow: {},
        ...extra,
      },
    });
  }

  it('enables row-level security on every table', async () => {
    const open = await prisma.$queryRawUnsafe<{ relname: string }[]>(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = $1 AND c.relkind = 'r' AND NOT c.relrowsecurity`,
      testSchema(),
    );
    expect(open).toEqual([]);
  });

  it('keeps the audit log append-only', async () => {
    const row = await prisma.auditLog.create({
      data: {
        organizationId,
        action: 'org.update',
        entityType: 'Organization',
      },
    });
    await expect(
      prisma.auditLog.update({
        where: { id: row.id },
        data: { action: 'tampered' },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.auditLog.delete({ where: { id: row.id } }),
    ).rejects.toThrow(/append-only/);
  });

  it('rejects non-positive allocations', async () => {
    for (const amount of ['0.00', '-1.00']) {
      await expect(
        prisma.paymentAllocation.create({
          data: {
            organizationId,
            paymentId,
            invoiceId,
            amount,
            createdById: userId,
          },
        }),
      ).rejects.toThrow(/PaymentAllocation_amount_positive/);
    }
  });

  it('rejects a signed amount that contradicts debit/credit', async () => {
    await expect(
      createTxn({ debit: '10.00', signedAmount: '10.00' }),
    ).rejects.toThrow(/BankTransaction_signedAmount_consistent/);
    await expect(
      createTxn({ debit: '10.00', signedAmount: '-10.00' }),
    ).resolves.toBeDefined();
  });

  it('allows an external transaction id once, and any number of rows without one', async () => {
    await createTxn({ externalTxnId: 'EXT-1', signedAmount: '1.00' });
    await expect(
      createTxn({ externalTxnId: 'EXT-1', signedAmount: '1.00' }),
    ).rejects.toThrow(/Unique constraint/);
    await createTxn({ signedAmount: '1.00' });
    await expect(createTxn({ signedAmount: '1.00' })).resolves.toBeDefined();
  });

  it('allows only one live match per transaction and payment', async () => {
    const txn = await createTxn({ signedAmount: '-100.00' });
    const match = (status: 'SUGGESTED' | 'CONFIRMED' | 'REJECTED') =>
      prisma.reconciliationMatch.create({
        data: {
          organizationId,
          bankTransactionId: txn.id,
          paymentId,
          status,
          matchClass: 'EXACT_MATCH',
          score: '100',
          reasons: [],
        },
      });
    await match('REJECTED');
    await match('SUGGESTED');
    await expect(match('CONFIRMED')).rejects.toThrow(/Unique constraint/);
    await expect(match('REJECTED')).resolves.toBeDefined();
  });

  it('keeps GSTIN unique among live vendors only', async () => {
    const vendor = (name: string, deletedAt?: Date) =>
      prisma.vendor.create({
        data: {
          organizationId,
          name,
          normalizedName: name,
          gstin: '29ABCDE1234F1Z5',
          deletedAt,
        },
      });
    await vendor('old', new Date());
    await vendor('live');
    await expect(vendor('second')).rejects.toThrow(/Unique constraint/);
  });
});
