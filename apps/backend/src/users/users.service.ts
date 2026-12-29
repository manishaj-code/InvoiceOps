import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import {
  PaginationQueryDto,
  parseSort,
  Sort,
  skipTake,
} from '../common/http/pagination';
import type { RequestContext } from '../common/http/request-context';
import { hashPassword, verifyPassword } from '../common/security/password';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import type {
  CreateUserDto,
  UpdateProfileDto,
  UpdateUserDto,
} from './dto/user.dto';

export interface UserView {
  id: string;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

const SORT_FIELDS = ['createdAt', 'name', 'email', 'role'] as const;
type SortField = (typeof SORT_FIELDS)[number];

const WITH_USER = {
  user: { select: { id: true, email: true, name: true, isActive: true } },
} satisfies Prisma.OrganizationMemberInclude;

type Member = Prisma.OrganizationMemberGetPayload<{
  include: typeof WITH_USER;
}>;

function toView(member: Member): UserView {
  return {
    id: member.user.id,
    email: member.user.email,
    name: member.user.name,
    role: member.role,
    isActive: member.isActive && member.user.isActive,
    createdAt: member.createdAt,
  };
}

function orderBy({
  field,
  direction,
}: Sort<SortField>): Prisma.OrganizationMemberOrderByWithRelationInput {
  if (field === 'name') return { user: { name: direction } };
  if (field === 'email') return { user: { email: direction } };
  return { [field]: direction };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenant: TenantPrisma,
    private readonly audit: AuditService,
  ) {}

  async list(
    organizationId: string,
    query: PaginationQueryDto,
  ): Promise<{ items: UserView[]; total: number }> {
    const sort = parseSort(query.sort, SORT_FIELDS, {
      field: 'createdAt',
      direction: 'asc',
    });
    const contains = { contains: query.q, mode: 'insensitive' as const };
    const where: Prisma.OrganizationMemberWhereInput = query.q
      ? { user: { OR: [{ name: contains }, { email: contains }] } }
      : {};
    const members = this.tenant.forOrg(organizationId).organizationMember;
    const [rows, total] = await Promise.all([
      members.findMany({
        where,
        include: WITH_USER,
        orderBy: orderBy(sort),
        ...skipTake(query),
      }),
      members.count({ where }),
    ]);
    return { items: rows.map(toView), total };
  }

  async create(
    actor: AuthUser,
    dto: CreateUserDto,
    context: RequestContext,
  ): Promise<UserView> {
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.tenant
        .forOrg(actor.organizationId)
        .$transaction(async (tx) => {
          const user = await tx.user.create({
            data: { email: dto.email, name: dto.name, passwordHash },
          });
          const member = await tx.organizationMember.create({
            data: {
              organizationId: actor.organizationId,
              userId: user.id,
              role: dto.role,
            },
            include: WITH_USER,
          });
          const view = toView(member);
          await this.audit.log(
            {
              ...this.auditBase(actor, user.id, context),
              action: 'user.create',
              after: { email: view.email, name: view.name, role: view.role },
            },
            tx,
          );
          return view;
        });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppException('CONFLICT', 'This email is already in use');
      }
      throw error;
    }
  }

  async update(
    actor: AuthUser,
    userId: string,
    dto: UpdateUserDto,
    context: RequestContext,
  ): Promise<UserView> {
    if (
      userId === actor.userId &&
      (dto.isActive === false || (dto.role && dto.role !== actor.role))
    ) {
      // Keeps an organization from losing its last administrator by accident.
      throw new AppException(
        'CONFLICT',
        'You cannot deactivate or change the role of your own account',
      );
    }
    return this.tenant.forOrg(actor.organizationId).$transaction(async (tx) => {
      const existing = await tx.organizationMember.findFirst({
        where: { userId },
        include: WITH_USER,
      });
      if (!existing) {
        throw new AppException('NOT_FOUND', 'User not found');
      }
      if (dto.name !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: { name: dto.name },
        });
      }
      const updated = await tx.organizationMember.update({
        where: { id: existing.id },
        data: { role: dto.role, isActive: dto.isActive },
        include: WITH_USER,
      });
      const before = toView(existing);
      const after = toView(updated);
      await this.audit.log(
        {
          ...this.auditBase(actor, userId, context),
          action: 'user.update',
          before: {
            name: before.name,
            role: before.role,
            isActive: before.isActive,
          },
          after: {
            name: after.name,
            role: after.role,
            isActive: after.isActive,
          },
        },
        tx,
      );
      return after;
    });
  }

  async updateProfile(
    actor: AuthUser,
    dto: UpdateProfileDto,
    context: RequestContext,
  ): Promise<{ id: string; email: string; name: string }> {
    if (dto.name === undefined && dto.newPassword === undefined) {
      throw new AppException('VALIDATION_FAILED', 'Nothing to update');
    }
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.userId },
    });
    let passwordHash: string | undefined;
    if (dto.newPassword !== undefined) {
      const matches = await verifyPassword(
        user.passwordHash,
        dto.currentPassword ?? '',
      );
      if (!matches) {
        // 400, not 401: the session is fine, so the client must not sign out.
        throw new AppException(
          'VALIDATION_FAILED',
          'Current password is incorrect',
        );
      }
      passwordHash = await hashPassword(dto.newPassword);
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: actor.userId },
        data: { name: dto.name, passwordHash },
        select: { id: true, email: true, name: true },
      });
      await this.audit.log(
        {
          ...this.auditBase(actor, actor.userId, context),
          action: 'user.update',
          before: { name: user.name },
          after: {
            name: updated.name,
            passwordChanged: passwordHash !== undefined,
          },
        },
        tx,
      );
      return updated;
    });
  }

  private auditBase(actor: AuthUser, userId: string, context: RequestContext) {
    return {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      entityType: 'User',
      entityId: userId,
      correlationId: context.requestId,
      ip: context.ip,
    };
  }
}
