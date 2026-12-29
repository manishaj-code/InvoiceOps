import { PrismaClient } from '@prisma/client';
import { scopeArgs, TENANT_MODELS, withOrg } from './tenant-prisma';

describe('tenant scoping', () => {
  it('covers every model except the tenant and the global user', () => {
    expect(TENANT_MODELS.has('Invoice')).toBe(true);
    expect(TENANT_MODELS.has('AuditLog')).toBe(true);
    expect(TENANT_MODELS.has('Organization')).toBe(false);
    expect(TENANT_MODELS.has('User')).toBe(false);
  });

  it('pins filters, overriding a supplied organizationId', () => {
    expect(
      scopeArgs('findMany', { where: { organizationId: 'other' } }, 'mine'),
    ).toEqual({ where: { organizationId: 'mine' } });
    expect(scopeArgs('count', undefined, 'mine')).toEqual({
      where: { organizationId: 'mine' },
    });
  });

  it('stamps creates and never moves a row on update', () => {
    expect(
      scopeArgs('createMany', { data: [{ a: 1 }, { a: 2 }] }, 'mine'),
    ).toEqual({
      data: [
        { a: 1, organizationId: 'mine' },
        { a: 2, organizationId: 'mine' },
      ],
    });
    expect(
      scopeArgs(
        'upsert',
        {
          where: { id: '1' },
          create: {},
          update: { organizationId: 'other', name: 'n' },
        },
        'mine',
      ),
    ).toEqual({
      where: { id: '1', organizationId: 'mine' },
      create: { organizationId: 'mine' },
      update: { name: 'n' },
    });
  });

  it('fails closed on unknown operations and a missing organization', () => {
    expect(() => scopeArgs('findRaw', {}, 'mine')).toThrow(/not supported/);
    expect(() => withOrg({} as PrismaClient, '')).toThrow(/required/);
  });
});
