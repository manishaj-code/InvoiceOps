// `assistant.action`: that a person confirmed something in the chat. The change itself is
// audited by the service that made it; this row adds that it came through the assistant.
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import type { AuthUser } from '../../common/auth/auth-user';
import type { RequestContext } from '../../common/http/request-context';
import { PrismaService } from '../../prisma/prisma.service';
import type { ActionClaims } from './action-token';

@Injectable()
export class ActionAuditService {
  private readonly logger = new Logger(ActionAuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * One row per confirmation, however often or concurrently it is repeated. A failure is
   * logged, not thrown: the action has already happened, and telling the person it failed
   * would be wrong. Repeating the confirmation writes the missing row.
   */
  async record(
    user: AuthUser,
    claims: ActionClaims,
    context: RequestContext,
  ): Promise<void> {
    const { organizationId, userId } = user;
    const { action, nonce, invoiceId, statementId } = claims;
    const { transactionId, matchId, paymentId, invoiceIds } = claims;
    const onStatement = statementId !== undefined;
    try {
      await this.prisma.$transaction(async (tx) => {
        const lock = `assistant-action:${nonce}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lock}))`;
        const written = await tx.auditLog.findFirst({
          where: {
            organizationId,
            action: 'assistant.action',
            after: { path: ['confirmationId'], equals: nonce },
          },
          select: { id: true },
        });
        if (written) return;
        await this.audit.log(
          {
            organizationId,
            actorId: userId,
            action: 'assistant.action',
            entityType: onStatement ? 'BankStatement' : 'Invoice',
            entityId: onStatement ? statementId : invoiceId,
            // Undefined members are left out of the stored JSON.
            after: {
              confirmationId: nonce,
              action,
              invoiceId,
              invoiceIds,
              transactionId,
              matchId,
              paymentId,
            },
            correlationId: context.requestId,
            ip: context.ip,
          },
          tx,
        );
      });
    } catch (error) {
      this.logger.error(
        `assistant.action audit row not written for ${action} (request ${context.requestId})`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
