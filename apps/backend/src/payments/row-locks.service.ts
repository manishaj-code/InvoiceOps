// `SELECT … FOR UPDATE` for the money rows (docs/07). Callers lock a payment
// before any invoice, and invoices in id order, so two requests cannot deadlock.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Env } from '../common/config/env';
import { rawTable } from '../prisma/raw-table';
import type { OrgTransaction } from '../prisma/tenant-prisma';

/** Generous because every statement is a round trip to a remote database. */
export const MONEY_TRANSACTION = { maxWait: 30_000, timeout: 90_000 };

@Injectable()
export class RowLocks {
  private readonly url: string;

  constructor(config: ConfigService<Env, true>) {
    this.url = config.get('DATABASE_URL', { infer: true });
  }

  async payment(tx: OrgTransaction, organizationId: string, id: string) {
    await this.lock(tx, 'Payment', organizationId, [id]);
  }

  async invoices(tx: OrgTransaction, organizationId: string, ids: string[]) {
    await this.lock(tx, 'Invoice', organizationId, ids);
  }

  /** Lock bank transactions before any payment. */
  async bankTransactions(
    tx: OrgTransaction,
    organizationId: string,
    ids: string[],
  ) {
    await this.lock(tx, 'BankTransaction', organizationId, ids);
  }

  async vendors(tx: OrgTransaction, organizationId: string, ids: string[]) {
    await this.lock(tx, 'Vendor', organizationId, ids);
  }

  /** Serializes payment numbering, and replays of one request, per org. */
  async nextPaymentNumber(tx: OrgTransaction, organizationId: string) {
    const key = `payment-number:${organizationId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const [row] = await tx.$queryRaw<{ last: number }[]>`
      SELECT COALESCE(MAX(CAST(SUBSTRING("paymentNumber" FROM 5) AS INTEGER)), 0)::int AS last
      FROM ${rawTable(this.url, 'Payment')}
      WHERE "organizationId" = ${organizationId}::uuid
        AND "paymentNumber" ~ '^PAY-[0-9]+$'`;
    return `PAY-${String(row.last + 1).padStart(6, '0')}`;
  }

  private async lock(
    tx: OrgTransaction,
    table: string,
    organizationId: string,
    ids: string[],
  ) {
    const list = Prisma.join(
      [...new Set(ids)].map((id) => Prisma.sql`${id}::uuid`),
    );
    await tx.$queryRaw`
      SELECT "id" FROM ${rawTable(this.url, table)}
      WHERE "organizationId" = ${organizationId}::uuid AND "id" IN (${list})
      ORDER BY "id" FOR UPDATE`;
  }
}
