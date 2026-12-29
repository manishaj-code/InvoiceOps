import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from './prisma.service';

/** Every model carrying organizationId (all except Organization and User). */
export const TENANT_MODELS: ReadonlySet<string> = new Set(
  Prisma.dmmf.datamodel.models
    .filter((model) =>
      model.fields.some((field) => field.name === 'organizationId'),
    )
    .map((model) => model.name),
);

const FILTERED = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'delete',
  'deleteMany',
]);
const UPDATES = new Set(['update', 'updateMany', 'updateManyAndReturn']);
const CREATES = new Set(['create', 'createMany', 'createManyAndReturn']);

type Args = Record<string, unknown>;

/** A row can never be moved to another organization through an update. */
function withoutTenant(data: unknown): Args {
  const copy = { ...(data as Args) };
  delete copy.organizationId;
  delete copy.organization;
  return copy;
}

export function scopeArgs(
  operation: string,
  args: unknown,
  organizationId: string,
): Args {
  const input = { ...((args ?? {}) as Args) };
  const where = () => ({ ...(input.where as Args), organizationId });
  const owned = (row: unknown) => ({ ...(row as Args), organizationId });

  if (FILTERED.has(operation)) return { ...input, where: where() };
  if (UPDATES.has(operation)) {
    return { ...input, where: where(), data: withoutTenant(input.data) };
  }
  if (CREATES.has(operation)) {
    const data = Array.isArray(input.data)
      ? input.data.map(owned)
      : owned(input.data);
    return { ...input, data };
  }
  if (operation === 'upsert') {
    return {
      ...input,
      where: where(),
      create: owned(input.create),
      update: withoutTenant(input.update),
    };
  }
  // Fail closed: an operation we do not understand must not run unscoped.
  throw new Error(`Operation ${operation} is not supported on tenant models`);
}

/**
 * A client whose tenant-model queries are pinned to one organization.
 * Not covered: raw SQL and nested writes/connects – pass scalar foreign keys and
 * check ownership of referenced rows with this client first.
 */
export function withOrg(client: PrismaClient, organizationId: string) {
  // Prisma drops `undefined` filters, which would silently unscope a query.
  if (!organizationId) throw new Error('organizationId is required');
  return client.$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          return query(scopeArgs(operation, args, organizationId));
        },
      },
    },
  });
}

export type OrgClient = ReturnType<typeof withOrg>;

/** The client passed to `OrgClient.$transaction` callbacks. */
export type OrgTransaction = Omit<
  OrgClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;

@Injectable()
export class TenantPrisma {
  constructor(private readonly prisma: PrismaService) {}

  forOrg(organizationId: string): OrgClient {
    return withOrg(this.prisma, organizationId);
  }
}
