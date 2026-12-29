/** Shapes returned by /auth (contracts §11). */
import type { Role } from './enums';

/** Mirrors backend common/permissions.ts; a test keeps the two lists equal. */
export const CAPABILITY_VALUES = [
  'invoice.upload',
  'invoice.process',
  'invoice.view',
  'invoice.correct',
  'invoice.submit',
  'invoice.approve',
  'invoice.reopen',
  'vendor.view',
  'vendor.write',
  'vendor.admin',
  'payment.view',
  'payment.write',
  'payment.reverse',
  'adjustment.write',
  'bank.import',
  'recon.manage',
  'report.view',
  'report.export',
  'user.manage',
  'org.manage',
  'email.manage',
  'dashboard.view',
  'audit.view',
] as const;

export type Capability = (typeof CAPABILITY_VALUES)[number];

export interface Profile {
  user: { id: string; email: string; name: string };
  organization: {
    id: string;
    name: string;
    baseCurrency: string;
    locale: string;
    moneyScale: number;
    confidenceHigh: number;
    confidenceLow: number;
    isDemo: boolean;
    requireSegregation: boolean;
  };
  role: Role;
  capabilities: Capability[];
  features: { emailIntake: boolean };
}

export type LoginResult = Profile & { accessToken: string; tokenType: 'Bearer' };
