// Record lookups shared by the figures and the invoice search. Both are org-scoped.
import { AppException } from '../../common/exceptions/app.exception';
import { normalizeName } from '../../common/normalize/identifiers';
import type { TenantPrisma } from '../../prisma/tenant-prisma';

export const MAX_VENDOR_CHOICES = 4;

/** Vendors matching what was typed; an exact name wins over names that only contain it. */
export async function findVendors(
  tenant: TenantPrisma,
  organizationId: string,
  typed: string,
): Promise<{ id: string; name: string }[]> {
  const wanted = normalizeName(typed);
  if (!wanted) return [];
  const found = await tenant.forOrg(organizationId).vendor.findMany({
    where: {
      deletedAt: null,
      mergedIntoId: null,
      normalizedName: { contains: wanted },
    },
    orderBy: { name: 'asc' },
    take: MAX_VENDOR_CHOICES + 1,
    select: { id: true, name: true, normalizedName: true },
  });
  const exact = found.filter((vendor) => vendor.normalizedName === wanted);
  return exact.length === 1 ? exact : found;
}

/** Most vendors read when looking for one named in a question. */
const MAX_VENDORS_SCANNED = 1000;

/**
 * The vendor of this organization whose full name the question contains, whatever the
 * wording around it ("spend with Globex", "does Globex have"). The longest name wins, so
 * "Acme Traders" is not read as another vendor called "Acme". Undefined when none is named.
 */
export async function vendorNamedIn(
  tenant: TenantPrisma,
  organizationId: string,
  message: string,
): Promise<string | undefined> {
  const text = ` ${message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;
  const vendors = await tenant.forOrg(organizationId).vendor.findMany({
    where: { deletedAt: null, mergedIntoId: null },
    select: { name: true, normalizedName: true },
    take: MAX_VENDORS_SCANNED,
  });
  const named = vendors
    .filter(
      (vendor) =>
        vendor.normalizedName.length > 1 &&
        text.includes(` ${vendor.normalizedName} `),
    )
    .sort((a, b) => b.normalizedName.length - a.normalizedName.length);
  return named[0]?.name;
}

/** An id of another organization is indistinguishable from a missing one. */
export async function assertOwnedInvoices(
  tenant: TenantPrisma,
  organizationId: string,
  ids: string[],
): Promise<void> {
  const owned = await tenant
    .forOrg(organizationId)
    .invoice.count({ where: { id: { in: ids }, deletedAt: null } });
  if (owned !== ids.length) {
    throw new AppException('NOT_FOUND', 'Invoice not found');
  }
}
