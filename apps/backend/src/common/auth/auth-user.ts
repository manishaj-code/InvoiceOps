import type { Role } from '@prisma/client';

/** The authenticated caller. `organizationId` is the only source of tenancy. */
export interface AuthUser {
  userId: string;
  organizationId: string;
  role: Role;
}
