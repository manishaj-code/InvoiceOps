import { Role } from '@prisma/client';

const ALL: readonly Role[] = [Role.ADMIN, Role.ACCOUNTANT, Role.APPROVER];
const ADMIN_ONLY: readonly Role[] = [Role.ADMIN];
const ADMIN_ACCOUNTANT: readonly Role[] = [Role.ADMIN, Role.ACCOUNTANT];
const ADMIN_APPROVER: readonly Role[] = [Role.ADMIN, Role.APPROVER];

/**
 * Capability → roles (contracts §11, mirrors docs/21). Conditional rules (own
 * submission, same-day reversal, limited report set) are enforced in services.
 */
export const CAPABILITIES = {
  'invoice.upload': ADMIN_ACCOUNTANT,
  'invoice.process': ADMIN_ACCOUNTANT,
  'invoice.view': ALL,
  'invoice.correct': ADMIN_ACCOUNTANT,
  'invoice.submit': ADMIN_ACCOUNTANT,
  'invoice.approve': ADMIN_APPROVER,
  'invoice.reopen': ADMIN_ONLY,
  'vendor.view': ALL,
  'vendor.write': ADMIN_ACCOUNTANT,
  'vendor.admin': ADMIN_ONLY,
  'payment.view': ADMIN_ACCOUNTANT,
  'payment.write': ADMIN_ACCOUNTANT,
  'payment.reverse': ADMIN_ACCOUNTANT,
  'adjustment.write': ADMIN_ONLY,
  'bank.import': ADMIN_ACCOUNTANT,
  'recon.manage': ADMIN_ACCOUNTANT,
  'report.view': ALL,
  'report.export': ALL,
  'user.manage': ADMIN_ONLY,
  'org.manage': ADMIN_ONLY,
  'email.manage': ADMIN_ONLY,
  'dashboard.view': ALL,
  'audit.view': ALL,
} as const satisfies Record<string, readonly Role[]>;

export type Capability = keyof typeof CAPABILITIES;

export function capabilitiesFor(role: Role): Capability[] {
  return (Object.keys(CAPABILITIES) as Capability[]).filter((capability) =>
    CAPABILITIES[capability].includes(role),
  );
}
