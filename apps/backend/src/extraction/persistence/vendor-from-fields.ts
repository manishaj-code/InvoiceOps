// A vendor record built from the vendor.* values read off an invoice. Used when
// extraction finds no stored vendor, and when a person asks for one explicitly.
import type { Vendor } from '@prisma/client';
import { normalizeName } from '../../common/normalize/identifiers';
import type { OrgClient } from '../../prisma/tenant-prisma';
import { gstinError, normalizeGstin } from '../../validation/gstin';

export type VendorWriter = Pick<OrgClient, 'vendor'>;

export interface VendorDraft {
  name: string;
  address: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  taxRegNo: string | null;
  currency: string | null;
}

const clean = (value: string | null | undefined): string | null =>
  value?.trim() || null;

/** null when the invoice has no vendor name to build a record from. */
export function vendorDraft(
  read: (fieldKey: string) => string | null | undefined,
  currency: string | null,
): VendorDraft | null {
  const name = clean(read('vendor.name'));
  if (!name || !normalizeName(name)) return null;
  const gstin = clean(read('vendor.gstin'));
  return {
    name,
    address: clean(read('vendor.address')),
    email: clean(read('vendor.email')),
    phone: clean(read('vendor.phone')),
    // A misread identifier would stop the right vendor matching later.
    gstin: gstin && !gstinError(gstin) ? normalizeGstin(gstin) : null,
    taxRegNo: clean(read('vendor.taxRegNo')),
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
  };
}

export function createVendorRecord(
  tx: VendorWriter,
  organizationId: string,
  draft: VendorDraft,
): Promise<Vendor> {
  return tx.vendor.create({
    data: {
      organizationId,
      ...draft,
      normalizedName: normalizeName(draft.name),
    },
  });
}
