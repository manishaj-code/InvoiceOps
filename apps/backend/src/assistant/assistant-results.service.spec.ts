// The proposal of an invoice whose bank match a person already confirmed.
import { MatchClass, Prisma, TxnReconState } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import type { PrismaService } from '../prisma/prisma.service';
import type { TenantPrisma } from '../prisma/tenant-prisma';
import { AssistantResultsService } from './assistant-results.service';
import type { AssistantInvoice } from './assistant.types';

const user = {
  userId: 'u1',
  organizationId: 'o1',
  role: 'ADMIN',
} as AuthUser;

const invoice = (paymentStatus: string) =>
  ({
    invoiceId: 'i1',
    invoiceNumber: 'INV-1',
    vendorName: 'Acme',
    currency: 'USD',
    totalAmount: '100.00',
    invoiceDate: '2026-12-01',
    dueDate: null,
    displayStatus: 'APPROVED',
    finished: true,
    paymentStatus,
    proposal: null,
  }) as unknown as AssistantInvoice;

const debit = (id: string, reconState: TxnReconState) => ({
  id,
  statementId: 's1',
  rowNumber: 1,
  txnDate: new Date('2026-12-05T00:00:00Z'),
  description: 'ACME INV-1',
  reference: id,
  signedAmount: new Prisma.Decimal('-100.00'),
  currency: 'USD',
  reconState,
});

const confirmed = {
  bankTransactionId: 't1',
  matchClass: MatchClass.EXACT_MATCH,
  score: new Prisma.Decimal('95'),
  bankTransaction: { txnDate: new Date('2026-12-05T00:00:00Z') },
  payment: { allocations: [{ invoiceId: 'i1' }] },
};

async function load(
  paymentStatus: string,
  matches: (typeof confirmed)[],
  rows: ReturnType<typeof debit>[],
) {
  const db = {
    bankStatement: {
      findFirst: jest.fn().mockResolvedValue({ id: 's1', fileName: 's.csv' }),
    },
    bankTransaction: { findMany: jest.fn().mockResolvedValue(rows) },
    reconciliationMatch: { findMany: jest.fn().mockResolvedValue(matches) },
  };
  const prisma = {
    organization: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ dateToleranceDays: 7 }),
    },
  };
  const service = new AssistantResultsService(
    { forOrg: () => db } as unknown as TenantPrisma,
    prisma as unknown as PrismaService,
  );
  jest.spyOn(service, 'invoices').mockResolvedValue([invoice(paymentStatus)]);
  return service.load(user, ['i1'], 's1', { allDebits: true });
}

describe('AssistantResultsService with a confirmed match', () => {
  it('says the paid invoice is already matched, not that nothing was found', async () => {
    const results = await load(
      'PAID',
      [confirmed],
      [debit('t1', TxnReconState.MATCHED)],
    );

    expect(results.invoices[0].proposal).toMatchObject({
      confirmed: true,
      matchClass: MatchClass.EXACT_MATCH,
      bankTransactionId: 't1',
      note: 'Already matched to the bank debit of 2026-12-05',
    });
    expect(results.reconciliation.debits[0].proposedInvoiceId).toBe('i1');
  });

  it('proposes no second debit for a paid and matched invoice', async () => {
    const results = await load(
      'PAID',
      [confirmed],
      [
        debit('t1', TxnReconState.MATCHED),
        debit('t2', TxnReconState.UNMATCHED),
      ],
    );

    expect(results.invoices[0].proposal?.bankTransactionId).toBe('t1');
    expect(results.reconciliation.unassignedDebitCount).toBe(1);
  });

  it('keeps proposing an open debit for a partly paid invoice', async () => {
    const results = await load(
      'PARTIALLY_PAID',
      [confirmed],
      [
        debit('t1', TxnReconState.MATCHED),
        debit('t2', TxnReconState.UNMATCHED),
      ],
    );

    expect(results.invoices[0].proposal?.bankTransactionId).toBe('t2');
    expect(results.invoices[0].proposal?.confirmed).toBeUndefined();
  });
});
