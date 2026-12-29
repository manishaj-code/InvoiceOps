import type { Organization, Role, User } from '@prisma/client';
import { Capability, capabilitiesFor } from '../common/permissions';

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
  /** Server-wide switches the UI follows. */
  features: { emailIntake: boolean };
}

/** Picks fields explicitly so hashes and lockout state can never leak. */
export function toProfile(
  user: User,
  organization: Organization,
  role: Role,
  features: Profile['features'],
): Profile {
  return {
    user: { id: user.id, email: user.email, name: user.name },
    organization: {
      id: organization.id,
      name: organization.name,
      baseCurrency: organization.baseCurrency,
      locale: organization.locale,
      moneyScale: organization.moneyScale,
      confidenceHigh: organization.confidenceHigh,
      confidenceLow: organization.confidenceLow,
      isDemo: organization.isDemo,
      requireSegregation: organization.requireSegregation,
    },
    role,
    // With email intake off nobody holds its capability, so its screens are not offered.
    capabilities: capabilitiesFor(role).filter(
      (capability) => features.emailIntake || capability !== 'email.manage',
    ),
    features,
  };
}
