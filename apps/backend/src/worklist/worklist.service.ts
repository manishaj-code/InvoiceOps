// Collects the open records a user may act on; `prioritise` decides the rest. Reads only.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../common/auth/auth-user';
import { Money } from '../common/money/money';
import { CAPABILITIES } from '../common/permissions';
import { computePaymentStatus } from '../payments/payment-status';
import { PrismaService } from '../prisma/prisma.service';
import { OrgClient, TenantPrisma } from '../prisma/tenant-prisma';
import { sumMatched } from '../reconciliation/match-store';
import type { RuleResult } from '../validation/rules/types';
import { prioritise } from './prioritise';
import type { WorkBankGroup, WorkInvoice, Worklist } from './worklist.types';

export const MAX_ITEMS = 50;

const WORK_SELECT = {
  id: true,
  invoiceNumber: true,
  vendorId: true,
  currency: true,
  totalAmount: true,
  allocatedAmount: true,
  processingStatus: true,
  reviewStatus: true,
  approvalStatus: true,
  paymentStatus: true,
  submittedById: true,
  dueDate: true,
  createdAt: true,
  document: { select: { fileName: true } },
  vendor: { select: { name: true } },
  adjustments: { select: { amount: true } },
  fields: {
    select: { fieldKey: true, currentValue: true, reviewRequired: true },
  },
  validations: {
    orderBy: { runAt: 'desc' },
    take: 1,
    select: { status: true, results: true },
  },
  jobs: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { lastError: true },
  },
  duplicatesAsSubject: {
    where: { matchedInvoice: { deletedAt: null } },
    select: { matchedInvoiceId: true, kind: true, decision: true },
  },
} satisfies Prisma.InvoiceSelect;

type Row = Prisma.InvoiceGetPayload<{ select: typeof WORK_SELECT }>;

const day = (value: Date) => value.toISOString().slice(0, 10);

function toWorkInvoice(row: Row): WorkInvoice {
  const validation = row.validations[0];
  const results = (validation?.results ?? []) as unknown as RuleResult[];
  const total = row.totalAmount ? Money.fromDecimal(row.totalAmount) : null;
  const { outstanding } = computePaymentStatus(
    total,
    Money.fromDecimal(row.allocatedAmount),
    row.adjustments.map((item) => Money.fromDecimal(item.amount)),
  );
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    fileName: row.document?.fileName ?? null,
    vendorId: row.vendorId,
    vendorName: row.vendor?.name ?? null,
    currency: row.currency,
    total: total?.toString() ?? null,
    outstanding: outstanding?.toString() ?? null,
    processingStatus: row.processingStatus,
    reviewStatus: row.reviewStatus,
    approvalStatus: row.approvalStatus,
    paymentStatus: row.paymentStatus,
    submittedById: row.submittedById,
    dueDate: row.dueDate ? day(row.dueDate) : null,
    createdAt: row.createdAt.toISOString(),
    validationStatus: validation?.status ?? null,
    duplicates: row.duplicatesAsSubject,
    matchedBy: [],
    fields: row.fields,
    lines: [],
    // Only what blocks: a warning is not a reason to stop.
    issues: results.filter(
      (result) => result.status === 'FAILED' && result.severity === 'ERROR',
    ),
    error: row.jobs[0]?.lastError ?? null,
  };
}

@Injectable()
export class WorklistService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
  ) {}

  async list(user: AuthUser, now: Date = new Date()): Promise<Worklist> {
    const db = this.tenant.forOrg(user.organizationId);
    const today = day(now);
    const reconciles = CAPABILITIES['recon.manage'].some(
      (r) => r === user.role,
    );
    const [rows, bank, organization] = await Promise.all([
      this.openInvoices(db, today),
      reconciles ? this.openBankRows(db) : [],
      this.prisma.organization.findUniqueOrThrow({
        where: { id: user.organizationId },
        select: { requireSegregation: true },
      }),
    ]);
    const items = prioritise({
      invoices: rows.map(toWorkInvoice),
      bank,
      actor: {
        userId: user.userId,
        role: user.role,
        requireSegregation: organization.requireSegregation,
      },
      today,
    });
    return {
      items: items.slice(0, MAX_ITEMS),
      total: items.length,
      omitted: Math.max(0, items.length - MAX_ITEMS),
      today,
    };
  }

  /** Failed readings, and processed invoices that still owe something. */
  private openInvoices(db: OrgClient, today: string) {
    return db.invoice.findMany({
      where: {
        deletedAt: null,
        OR: [
          { processingStatus: 'FAILED' },
          {
            processingStatus: 'SUCCEEDED',
            paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
            // An approved invoice is work only once overdue, or if it is a copy.
            OR: [
              { approvalStatus: { not: 'APPROVED' } },
              { dueDate: { lt: new Date(`${today}T00:00:00Z`) } },
              {
                duplicatesAsSubject: {
                  some: { decision: { not: 'DISMISSED' } },
                },
              },
            ],
          },
        ],
      },
      select: WORK_SELECT,
    });
  }

  private async openBankRows(db: OrgClient): Promise<WorkBankGroup[]> {
    const rows = await db.bankTransaction.findMany({
      where: { signedAmount: { lt: 0 }, reconState: { not: 'MATCHED' } },
      select: {
        statementId: true,
        currency: true,
        signedAmount: true,
        txnDate: true,
        statement: { select: { fileName: true } },
        matches: {
          where: { status: 'CONFIRMED' },
          select: { matchedAmount: true },
        },
      },
    });
    const groups = new Map<
      string,
      Omit<WorkBankGroup, 'amount'> & { open: Money }
    >();
    for (const row of rows) {
      const key = `${row.statementId}:${row.currency}`;
      const paidOut = Money.zero().sub(Money.fromDecimal(row.signedAmount));
      const open = paidOut.sub(sumMatched(row.matches));
      const date = day(row.txnDate);
      const group = groups.get(key);
      if (!group) {
        groups.set(key, {
          statementId: row.statementId,
          statementName: row.statement.fileName,
          currency: row.currency,
          rows: 1,
          oldest: date,
          open,
        });
        continue;
      }
      group.rows += 1;
      group.open = group.open.add(open);
      if (date < group.oldest) group.oldest = date;
    }
    return [...groups.values()].map(({ open, ...group }) => ({
      ...group,
      amount: open.toString(),
    }));
  }
}
