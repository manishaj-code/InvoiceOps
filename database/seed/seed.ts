// Seeding and reset of the demo organization. Only that organization is touched.
import type { PrismaClient } from '@prisma/client';
import { seedIdentity, seedParties } from './identity';
import { seedInvoices } from './invoices';
import { seedPayments, seedStatement } from './money-movement';
import { seedReviewResults } from './review';
import { DEMO_ORG_ID } from './support';

export const DEFAULT_DEMO_PASSWORD = 'Demo#12345';

export interface SeedOptions {
  password?: string;
  /** Delete the demo organization's business data first. */
  reset?: boolean;
}

/** Child tables first. Users, memberships and the append-only audit log stay. */
async function clearDemoData(prisma: PrismaClient): Promise<void> {
  const organization = await prisma.organization.findUnique({
    where: { id: DEMO_ORG_ID },
    select: { isDemo: true },
  });
  if (!organization) return;
  if (!organization.isDemo) {
    throw new Error(
      'Refusing to reset: the organization is not marked as demo',
    );
  }

  const where = { organizationId: DEMO_ORG_ID };
  await prisma.$transaction([
    prisma.reconciliationMatch.deleteMany({ where }),
    prisma.reconciliation.deleteMany({ where }),
    prisma.bankTransaction.deleteMany({ where }),
    prisma.bankStatement.deleteMany({ where }),
    prisma.paymentAllocation.deleteMany({ where }),
    prisma.payment.deleteMany({ where }),
    prisma.invoiceAdjustment.deleteMany({ where }),
    prisma.approval.deleteMany({ where }),
    prisma.duplicateDetection.deleteMany({ where }),
    prisma.invoiceValidation.deleteMany({ where }),
    prisma.fieldCorrection.deleteMany({ where }),
    prisma.invoiceField.deleteMany({ where }),
    prisma.invoiceLineItem.deleteMany({ where }),
    prisma.invoiceTax.deleteMany({ where }),
    prisma.invoiceExtraction.deleteMany({ where }),
    prisma.processingJob.deleteMany({ where }),
    prisma.invoiceDocument.deleteMany({ where }),
    // Email history would point at the deleted invoices. Mailbox settings stay.
    prisma.emailAttachment.deleteMany({ where }),
    prisma.emailMessage.deleteMany({ where }),
    prisma.invoice.deleteMany({ where }),
    prisma.customer.deleteMany({ where }),
    prisma.vendor.deleteMany({ where }),
  ]);
}

export async function seedDemo(
  prisma: PrismaClient,
  { password = DEFAULT_DEMO_PASSWORD, reset = false }: SeedOptions = {},
): Promise<void> {
  if (reset) await clearDemoData(prisma);
  await seedIdentity(prisma, password, reset);
  await seedParties(prisma);
  await seedInvoices(prisma);
  await seedPayments(prisma);
  await seedStatement(prisma);
  await seedReviewResults(prisma);
}

export async function countDemoRows(
  prisma: PrismaClient,
): Promise<Record<string, number>> {
  const where = { organizationId: DEMO_ORG_ID };
  return {
    members: await prisma.organizationMember.count({ where }),
    vendors: await prisma.vendor.count({ where }),
    customers: await prisma.customer.count({ where }),
    invoices: await prisma.invoice.count({ where }),
    fields: await prisma.invoiceField.count({ where }),
    lineItems: await prisma.invoiceLineItem.count({ where }),
    taxes: await prisma.invoiceTax.count({ where }),
    approvals: await prisma.approval.count({ where }),
    duplicates: await prisma.duplicateDetection.count({ where }),
    validations: await prisma.invoiceValidation.count({ where }),
    payments: await prisma.payment.count({ where }),
    allocations: await prisma.paymentAllocation.count({ where }),
    bankStatements: await prisma.bankStatement.count({ where }),
    bankTransactions: await prisma.bankTransaction.count({ where }),
  };
}
