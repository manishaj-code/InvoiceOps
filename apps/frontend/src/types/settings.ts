/** Shapes returned by /users and /organization. */
import type { Role } from './enums';

export interface Member {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export const TAX_REGIMES = ['GENERIC', 'IN_GST'] as const;

export interface OrganizationSettings {
  id: string;
  name: string;
  baseCurrency: string;
  locale: string;
  moneyScale: number;
  roundingTolerance: string;
  confidenceHigh: number;
  confidenceLow: number;
  dateToleranceDays: number;
  requireSegregation: boolean;
  requireLineItems: boolean;
  taxRegime: (typeof TAX_REGIMES)[number];
  isDemo: boolean;
}
