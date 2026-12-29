// Vendor records: list, create, edit, deactivate and suggest (docs/03 FR-VEN).
import { Injectable } from '@nestjs/common';
import { Prisma, Vendor } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import { parseSort, skipTake } from '../common/http/pagination';
import type { RequestContext } from '../common/http/request-context';
import { normalizeName } from '../common/normalize/identifiers';
import { matchParty } from '../extraction/persistence/party-match';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { gstinError, normalizeGstin } from '../validation/gstin';
import type {
  CreateVendorDto,
  ListVendorsDto,
  SuggestVendorDto,
  UpdateVendorDto,
} from './dto/vendor.dto';
import { vendorNotFound, vendorView } from './vendor.views';

const SORT_FIELDS = ['name', 'createdAt'] as const;
const EDITABLE = [
  'name',
  'address',
  'email',
  'phone',
  'gstin',
  'taxRegNo',
  'currency',
] as const;

/** A GSTIN is checked for form only when a person enters it. */
function checkedGstin(value: string): string {
  const problem = gstinError(value);
  if (problem) {
    throw new AppException('VALIDATION_FAILED', `The GSTIN ${problem}`, [
      { field: 'gstin', message: problem },
    ]);
  }
  return normalizeGstin(value);
}

function gstinConflict(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    throw new AppException('CONFLICT', 'A vendor with this GSTIN exists');
  }
  throw error;
}

@Injectable()
export class VendorService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  async list(organizationId: string, query: ListVendorsDto) {
    const db = this.tenant.forOrg(organizationId);
    const contains = query.q?.trim();
    const state = query.state ?? 'ACTIVE';
    const where: Prisma.VendorWhereInput = {
      deletedAt: null,
      ...(state !== 'ALL' && { isActive: state === 'ACTIVE' }),
      ...(contains && {
        OR: [
          { name: { contains, mode: 'insensitive' } },
          { gstin: { contains, mode: 'insensitive' } },
          { taxRegNo: { contains, mode: 'insensitive' } },
        ],
      }),
    };
    const sort = parseSort(query.sort, SORT_FIELDS, {
      field: 'name',
      direction: 'asc',
    });
    const [rows, total] = await Promise.all([
      db.vendor.findMany({
        where,
        orderBy: [{ [sort.field]: sort.direction }, { id: 'asc' }],
        ...skipTake(query),
      }),
      db.vendor.count({ where }),
    ]);
    return { items: rows.map(vendorView), total };
  }

  /** Only a suggestion: a person confirms the link. */
  async suggest(organizationId: string, query: SuggestVendorDto) {
    const vendors = await this.tenant.forOrg(organizationId).vendor.findMany({
      where: { deletedAt: null, mergedIntoId: null, isActive: true },
    });
    const match = matchParty(
      vendors,
      query.name?.trim() || null,
      query.gstin?.trim() || null,
    );
    const byId = (id: string) => vendorView(vendors.find((v) => v.id === id)!);
    return {
      exact: match.linkedId ? byId(match.linkedId) : null,
      similar: match.suggestions.map((item) => byId(item.id)),
    };
  }

  async create(user: AuthUser, dto: CreateVendorDto, context: RequestContext) {
    const { organizationId } = user;
    const db = this.tenant.forOrg(organizationId);
    const data = {
      organizationId,
      name: dto.name,
      normalizedName: normalizeName(dto.name),
      address: dto.address ?? null,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      gstin: dto.gstin ? checkedGstin(dto.gstin) : null,
      taxRegNo: dto.taxRegNo ?? null,
      currency: dto.currency ?? null,
    };
    const created = await db
      .$transaction(async (tx) => {
        const row = await tx.vendor.create({ data });
        await this.log(user, 'vendor.create', row.id, context, tx, {
          after: this.snapshot(row),
        });
        return row;
      })
      .catch(gstinConflict);
    return vendorView(created);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateVendorDto,
    context: RequestContext,
  ) {
    const db = this.tenant.forOrg(user.organizationId);
    const current = await this.live(user.organizationId, id);

    const changes: Prisma.VendorUncheckedUpdateManyInput = {};
    const before: Record<string, string | null> = {};
    const after: Record<string, string | null> = {};
    for (const key of EDITABLE) {
      let value = dto[key];
      if (value === undefined || value === current[key]) continue;
      // An unchanged stored GSTIN is left alone, even if it would not pass.
      if (key === 'gstin' && value) value = checkedGstin(value);
      Object.assign(changes, { [key]: value });
      before[key] = current[key];
      after[key] = value;
    }
    if (!Object.keys(after).length) return vendorView(current);
    if (dto.name) changes.normalizedName = normalizeName(dto.name);

    await db
      .$transaction(async (tx) => {
        await tx.vendor.updateMany({ where: { id }, data: changes });
        await this.log(user, 'vendor.update', id, context, tx, {
          before,
          after,
        });
      })
      .catch(gstinConflict);
    return vendorView(await this.live(user.organizationId, id));
  }

  /** Stops new links and suggestions; history and balances are unchanged. */
  async deactivate(user: AuthUser, id: string, context: RequestContext) {
    const db = this.tenant.forOrg(user.organizationId);
    const current = await this.live(user.organizationId, id);
    if (!current.isActive) return vendorView(current);
    await db.$transaction(async (tx) => {
      await tx.vendor.updateMany({
        where: { id },
        data: { isActive: false },
      });
      await this.log(user, 'vendor.deactivate', id, context, tx, {
        before: { isActive: true },
        after: { isActive: false },
      });
    });
    return vendorView(await this.live(user.organizationId, id));
  }

  /** A vendor that can still be edited: not deleted and not merged away. */
  private async live(organizationId: string, id: string): Promise<Vendor> {
    const row = await this.tenant.forOrg(organizationId).vendor.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw vendorNotFound();
    if (row.mergedIntoId) {
      throw new AppException('CONFLICT', 'This vendor was merged into another');
    }
    return row;
  }

  private snapshot(row: Vendor) {
    return Object.fromEntries(EDITABLE.map((key) => [key, row[key]]));
  }

  private log(
    user: AuthUser,
    action: 'vendor.create' | 'vendor.update' | 'vendor.deactivate',
    entityId: string,
    context: RequestContext,
    tx: Parameters<AuditService['log']>[1],
    change: { before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue },
  ) {
    return this.audit.log(
      {
        organizationId: user.organizationId,
        actorId: user.userId,
        action,
        entityType: 'Vendor',
        entityId,
        ...change,
        correlationId: context.requestId,
        ip: context.ip,
      },
      tx,
    );
  }
}
