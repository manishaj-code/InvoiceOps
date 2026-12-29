import type { Vendor } from '@prisma/client';
import { AppException } from '../common/exceptions/app.exception';

export const vendorNotFound = () =>
  new AppException('NOT_FOUND', 'Vendor not found');

export function vendorView(row: Vendor) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    email: row.email,
    phone: row.phone,
    gstin: row.gstin,
    taxRegNo: row.taxRegNo,
    currency: row.currency,
    isActive: row.isActive,
    mergedIntoId: row.mergedIntoId,
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
