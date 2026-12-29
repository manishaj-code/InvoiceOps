// Demo payments, allocations and one imported bank statement.
import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { rowFingerprint } from '../../apps/backend/src/reconciliation/row-fingerprint';
import { PAYMENTS, SEEDED_STATEMENT } from './banking';
import { INVOICES, VENDORS } from './dataset';
import { invoiceId } from './invoices';
import { day, DEMO_ORG_ID, seedId } from './support';

export async function seedPayments(prisma: PrismaClient): Promise<void> {
  const createdById = seedId('user:ACCOUNTANT');
  const payments = PAYMENTS.map((payment, index) => ({
    id: seedId(`payment:${index}`),
    organizationId: DEMO_ORG_ID,
    paymentNumber: `PAY-${String(index + 1).padStart(6, '0')}`,
    vendorId: seedId(`vendor:${payment.vendor}`),
    paymentDate: day(payment.date),
    amount: payment.amount,
    currency: VENDORS[payment.vendor].currency,
    reference: payment.reference,
    createdById,
    isDemo: true,
    createdAt: day(payment.date),
  }));
  await prisma.payment.createMany({ data: payments, skipDuplicates: true });

  const allocations = PAYMENTS.flatMap((payment, index) => {
    if (!payment.invoiceNumber) return [];
    const target = INVOICES.findIndex(
      (invoice) =>
        invoice.number === payment.invoiceNumber &&
        invoice.state === 'APPROVED',
    );
    if (target < 0) {
      throw new Error(
        `No approved invoice ${payment.invoiceNumber} to allocate`,
      );
    }
    return [
      {
        id: seedId(`allocation:${index}`),
        organizationId: DEMO_ORG_ID,
        paymentId: seedId(`payment:${index}`),
        invoiceId: invoiceId(target),
        amount: payment.amount,
        createdById,
        createdAt: day(payment.date),
      },
    ];
  });
  await prisma.paymentAllocation.createMany({
    data: allocations,
    skipDuplicates: true,
  });
}

export async function seedStatement(prisma: PrismaClient): Promise<void> {
  const { fileName, accountLabel, rows } = SEEDED_STATEMENT;
  const statementId = seedId('statement:0');

  await prisma.bankStatement.createMany({
    data: [
      {
        id: statementId,
        organizationId: DEMO_ORG_ID,
        fileName,
        // No file exists in storage for a seeded statement; the key says so.
        storageKey: `seed-only/${fileName}`,
        sha256: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
        accountLabel,
        columnMapping: { source: 'demo-seed' },
        rowCount: rows.length,
        importedRows: rows.length,
        importedById: seedId('user:ACCOUNTANT'),
        isDemo: true,
      },
    ],
    skipDuplicates: true,
  });

  const transactions: Prisma.BankTransactionCreateManyInput[] = rows.map(
    (row, index) => {
      const outgoing = row.signedAmount.startsWith('-');
      const amount = row.signedAmount.replace('-', '');
      return {
        id: seedId(`txn:${index}`),
        organizationId: DEMO_ORG_ID,
        statementId,
        rowFingerprint: rowFingerprint({ ...row, accountLabel, occurrence: 0 }),
        rowNumber: index + 1,
        txnDate: day(row.date),
        description: row.description,
        reference: row.reference || null,
        debit: outgoing ? amount : null,
        credit: outgoing ? null : amount,
        signedAmount: row.signedAmount,
        currency: row.currency,
        rawRow: { ...row },
      };
    },
  );
  await prisma.bankTransaction.createMany({
    data: transactions,
    skipDuplicates: true,
  });
}
