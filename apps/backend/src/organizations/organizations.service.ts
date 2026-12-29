import { Injectable } from '@nestjs/common';
import type { Organization } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { Money } from '../common/money/money';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateOrganizationDto } from './dto/update-organization.dto';

const TOLERANCE_SCALE = 4;

function toSettings(organization: Organization) {
  return {
    id: organization.id,
    name: organization.name,
    baseCurrency: organization.baseCurrency,
    locale: organization.locale,
    moneyScale: organization.moneyScale,
    roundingTolerance: Money.fromDecimal(
      organization.roundingTolerance,
    ).toString(TOLERANCE_SCALE),
    confidenceHigh: organization.confidenceHigh,
    confidenceLow: organization.confidenceLow,
    dateToleranceDays: organization.dateToleranceDays,
    requireSegregation: organization.requireSegregation,
    requireLineItems: organization.requireLineItems,
    taxRegime: organization.taxRegime,
    isDemo: organization.isDemo,
  };
}

export type OrganizationSettings = ReturnType<typeof toSettings>;

/** `Organization` is the tenant itself: it is addressed by the token's id. */
@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(organizationId: string): Promise<OrganizationSettings> {
    return toSettings(
      await this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
      }),
    );
  }

  async update(
    actor: AuthUser,
    dto: UpdateOrganizationDto,
    context: RequestContext,
  ): Promise<OrganizationSettings> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.organization.findUniqueOrThrow({
        where: { id: actor.organizationId },
      });
      const high = dto.confidenceHigh ?? existing.confidenceHigh;
      const low = dto.confidenceLow ?? existing.confidenceLow;
      if (low > high) {
        throw new AppException(
          'VALIDATION_FAILED',
          'confidenceLow cannot be greater than confidenceHigh',
        );
      }
      const updated = await tx.organization.update({
        where: { id: actor.organizationId },
        data: { ...dto },
      });
      const before = toSettings(existing);
      const after = toSettings(updated);
      await this.audit.log(
        {
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: 'org.update',
          entityType: 'Organization',
          entityId: actor.organizationId,
          before,
          after,
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return after;
    });
  }
}
