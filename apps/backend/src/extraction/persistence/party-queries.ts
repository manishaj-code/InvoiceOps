// The candidates `matchParty` chooses from, for extraction and for corrections.
import type { OrgClient } from '../../prisma/tenant-prisma';

const select = {
  id: true,
  name: true,
  normalizedName: true,
  gstin: true,
} as const;

export const vendorCandidates = (db: OrgClient) =>
  db.vendor.findMany({
    where: { deletedAt: null, mergedIntoId: null },
    select,
  });

export const customerCandidates = (db: OrgClient) =>
  db.customer.findMany({ select });
