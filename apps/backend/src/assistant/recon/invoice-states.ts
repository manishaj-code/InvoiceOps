// What the invoices look like after a confirmed change, in words. Read-only, after the fact.
import { Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../../common/auth/auth-user';
import { TenantPrisma } from '../../prisma/tenant-prisma';
import type { ActionClaims } from '../actions/action-token';
import { InvoicePositions, numberOf } from './invoice-position';

const STATE: Record<string, string> = {
  PAID: 'is paid',
  PARTIALLY_PAID: 'is partly paid',
  UNPAID: 'is unpaid',
  VOID: 'is void',
};

@Injectable()
export class InvoiceStates {
  private readonly logger = new Logger(InvoiceStates.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly positions: InvoicePositions,
  ) {}

  /**
   * Empty when the action concerns no invoice. A failed read is logged, not thrown: the
   * change is already saved, and reporting a failure would be wrong.
   */
  async describe(user: AuthUser, claims: ActionClaims): Promise<string> {
    try {
      const ids = await this.invoiceIds(user.organizationId, claims);
      if (ids.length === 0) return '';
      const invoices = await this.positions.load(user.organizationId, ids);
      return invoices
        .map((invoice) => {
          const owed =
            invoice.paymentStatus === 'PARTIALLY_PAID' && invoice.outstanding
              ? `, ${invoice.outstanding.toString()} ${invoice.currency} outstanding`
              : '';
          return ` ${numberOf(invoice)} ${STATE[invoice.paymentStatus] ?? invoice.paymentStatus}${owed}.`;
        })
        .join('');
    } catch (error) {
      this.logger.error(
        `Invoice state not read after ${claims.action}`,
        error instanceof Error ? error.stack : String(error),
      );
      return '';
    }
  }

  private async invoiceIds(
    organizationId: string,
    claims: ActionClaims,
  ): Promise<string[]> {
    if (claims.action === 'record_payment' || claims.action === 'allocate') {
      return claims.invoiceIds ?? (claims.invoiceId ? [claims.invoiceId] : []);
    }
    const db = this.tenant.forOrg(organizationId);
    let paymentId = claims.paymentId;
    if (!paymentId && claims.matchId) {
      const match = await db.reconciliationMatch.findFirst({
        where: { id: claims.matchId },
        select: { paymentId: true },
      });
      paymentId = match?.paymentId ?? undefined;
    }
    if (!paymentId) return [];
    const allocations = await db.paymentAllocation.findMany({
      where: { paymentId, reversedAt: null },
      select: { invoiceId: true },
      orderBy: { createdAt: 'asc' },
    });
    return [...new Set(allocations.map((a) => a.invoiceId))];
  }
}
