import type { Role } from '@/types/enums';

const LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  ACCOUNTANT: 'Accountant',
  APPROVER: 'Approver',
};

export const roleLabel = (role: Role): string => LABELS[role];
