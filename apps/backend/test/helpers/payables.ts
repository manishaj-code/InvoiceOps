// Rows the vendor and payment tests start from.
import { Prisma, PrismaClient } from '@prisma/client';
import { normalizeName } from '../../src/common/normalize/identifiers';

export function makeVendor(
  prisma: PrismaClient,
  organizationId: string,
  name: string,
  extra: Partial<Prisma.VendorUncheckedCreateInput> = {},
) {
  return prisma.vendor.create({
    data: {
      organizationId,
      name,
      normalizedName: normalizeName(name),
      ...extra,
    },
  });
}

/** A processed, approved USD invoice unless told otherwise. */
export function makeInvoice(
  prisma: PrismaClient,
  organizationId: string,
  totalAmount: string,
  extra: Partial<Prisma.InvoiceUncheckedCreateInput> = {},
) {
  return prisma.invoice.create({
    data: {
      organizationId,
      totalAmount,
      currency: 'USD',
      processingStatus: 'SUCCEEDED',
      reviewStatus: 'REVIEWED',
      approvalStatus: 'APPROVED',
      ...extra,
    },
  });
}
