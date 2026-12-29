// Bank rows typed in by hand instead of imported (docs/16). They land in one
// manual statement per account and from there go through the same matching,
// confirmation and reversal as imported rows. A row that holds a confirmed match
// is a financial decision, so it is changed only after that match is reversed.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import type {
  CreateManualTransactionDto,
  UpdateManualTransactionDto,
} from './dto/manual-transaction.dto';
import { ManualRow, toManualRow } from './manual/manual-row';
import { refreshTxnStates } from './match-store';
import { transactionNotFound } from './reconciliation.errors';
import { transactionView, TXN_INCLUDE } from './reconciliation.views';

/** Identical rows one account can hold; beyond it the entry is certainly a mistake. */
const MAX_IDENTICAL_ROWS = 50;
const importLockKey = (organizationId: string) =>
  `bank-import:${organizationId}`;

@Injectable()
export class ManualTransactionService {
  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
  ) {}

  async create(
    user: AuthUser,
    dto: CreateManualTransactionDto,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const { baseCurrency } = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { baseCurrency: true },
    });
    const accountLabel = dto.accountLabel;
    const row = toManualRow(dto, { currency: baseCurrency, accountLabel });

    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      // Shared with the CSV import, which also checks for rows already held.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${importLockKey(organizationId)}))`;
      const statement =
        (await tx.bankStatement.findFirst({
          where: { source: 'MANUAL', accountLabel },
        })) ??
        (await tx.bankStatement.create({
          data: {
            organizationId,
            source: 'MANUAL',
            fileName: `Manual entries · ${accountLabel}`,
            accountLabel,
            importedById: userId,
          },
        }));
      const fingerprint = await this.freeFingerprint(
        tx,
        row,
        undefined,
        dto.allowDuplicate,
      );
      const { _max } = await tx.bankTransaction.aggregate({
        where: { statementId: statement.id },
        _max: { rowNumber: true },
      });
      const created = await tx.bankTransaction.create({
        data: {
          organizationId,
          statementId: statement.id,
          externalTxnId: row.externalTxnId,
          rowFingerprint: fingerprint,
          rowNumber: (_max.rowNumber ?? 0) + 1,
          ...columns(row),
          rawRow: { entry: 'manual', ...typed(dto) },
        },
      });
      await this.syncStatement(tx, statement.id);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'bank.transaction_added',
          entityType: 'BankTransaction',
          entityId: created.id,
          after: auditShape(row, statement.id),
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return {
        statementId: statement.id,
        transaction: transactionView(
          await tx.bankTransaction.findFirstOrThrow({
            where: { id: created.id },
            include: TXN_INCLUDE,
          }),
        ),
      };
    }, MONEY_TRANSACTION);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateManualTransactionDto,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const { baseCurrency } = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { baseCurrency: true },
    });
    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${importLockKey(organizationId)}))`;
      const current = await this.editable(tx, organizationId, id);
      const row = toManualRow(dto, {
        currency: baseCurrency,
        accountLabel: current.statement.accountLabel ?? '',
      });
      const fingerprint = await this.freeFingerprint(
        tx,
        row,
        id,
        dto.allowDuplicate,
      );
      await tx.bankTransaction.update({
        where: { id },
        data: {
          externalTxnId: row.externalTxnId,
          rowFingerprint: fingerprint,
          ...columns(row),
          rawRow: { entry: 'manual', ...typed(dto) },
        },
      });
      // Suggestions were scored on the old date, amount and text.
      await tx.reconciliationMatch.deleteMany({
        where: { bankTransactionId: id, status: 'SUGGESTED' },
      });
      await refreshTxnStates(tx, [id]);
      await this.syncStatement(tx, current.statementId);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'bank.transaction_updated',
          entityType: 'BankTransaction',
          entityId: id,
          before: auditShape(
            {
              txnDate: current.txnDate.toISOString().slice(0, 10),
              description: current.description ?? '',
              reference: current.reference ?? '',
              externalTxnId: current.externalTxnId,
              signedAmount: current.signedAmount.toFixed(2),
              currency: current.currency,
            },
            current.statementId,
          ),
          after: auditShape(row, current.statementId),
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return transactionView(
        await tx.bankTransaction.findFirstOrThrow({
          where: { id },
          include: TXN_INCLUDE,
        }),
      );
    }, MONEY_TRANSACTION);
  }

  async delete(user: AuthUser, id: string, context: RequestContext) {
    const { organizationId, userId } = user;
    return this.tenant.forOrg(organizationId).$transaction(async (tx) => {
      const current = await this.editable(tx, organizationId, id);
      await tx.reconciliationMatch.deleteMany({
        where: { bankTransactionId: id },
      });
      await tx.bankTransaction.deleteMany({ where: { id } });
      await this.syncStatement(tx, current.statementId);
      await this.audit.log(
        {
          organizationId,
          actorId: userId,
          action: 'bank.transaction_deleted',
          entityType: 'BankTransaction',
          entityId: id,
          before: auditShape(
            {
              txnDate: current.txnDate.toISOString().slice(0, 10),
              description: current.description ?? '',
              reference: current.reference ?? '',
              externalTxnId: current.externalTxnId,
              signedAmount: current.signedAmount.toFixed(2),
              currency: current.currency,
            },
            current.statementId,
          ),
          correlationId: context.requestId,
          ip: context.ip,
        },
        tx,
      );
      return { transactionId: id, statementId: current.statementId };
    }, MONEY_TRANSACTION);
  }

  /** The row, locked, once it is known to be a manual row without a confirmed match. */
  private async editable(
    tx: OrgTransaction,
    organizationId: string,
    id: string,
  ) {
    const current = await tx.bankTransaction.findFirst({
      where: { id },
      include: { statement: true },
    });
    if (!current) throw transactionNotFound();
    // A confirm on this row waits until the change has finished.
    await this.locks.bankTransactions(tx, organizationId, [id]);
    if (current.statement.source !== 'MANUAL') {
      throw new AppException(
        'CONFLICT',
        'Only rows that were entered by hand can be changed. Imported rows come from the bank file.',
      );
    }
    const confirmed = await tx.reconciliationMatch.count({
      where: { bankTransactionId: id, status: 'CONFIRMED' },
    });
    if (confirmed) {
      throw new AppException(
        'CONFLICT',
        'This row has a confirmed match. Reverse it before changing the row',
        { confirmedMatches: confirmed },
      );
    }
    return current;
  }

  /**
   * The row's identity. A bank id, or an identical row, already held is refused
   * unless the person confirmed an identical row is meant (two equal payments on
   * one day are real); then it takes the next free occurrence.
   */
  private async freeFingerprint(
    tx: OrgTransaction,
    row: ManualRow,
    exceptId: string | undefined,
    allowDuplicate: boolean | undefined,
  ): Promise<string> {
    const others = { id: exceptId ? { not: exceptId } : undefined };
    if (row.externalTxnId) {
      const same = await tx.bankTransaction.findFirst({
        where: { externalTxnId: row.externalTxnId, ...others },
        select: { id: true, statementId: true },
      });
      if (same) {
        throw new AppException(
          'CONFLICT',
          `Transaction ${row.externalTxnId} is already recorded`,
          { reason: 'DUPLICATE_EXTERNAL_ID', transactionId: same.id },
        );
      }
      return row.fingerprint(0);
    }
    const candidates = Array.from({ length: MAX_IDENTICAL_ROWS }, (_, n) =>
      row.fingerprint(n),
    );
    const held = await tx.bankTransaction.findMany({
      where: { rowFingerprint: { in: candidates }, ...others },
      select: { id: true, rowFingerprint: true },
    });
    const taken = new Set(held.map((h) => h.rowFingerprint));
    const free = candidates.find((print) => !taken.has(print));
    if (!free) {
      throw new AppException(
        'CONFLICT',
        'This row has been entered too many times',
      );
    }
    if (taken.size && !allowDuplicate) {
      throw new AppException(
        'CONFLICT',
        'A row with the same date, amount and text is already recorded. Confirm that this is a separate transaction to add it anyway',
        {
          reason: 'POSSIBLE_DUPLICATE',
          transactionId: held[0].id,
        },
      );
    }
    return free;
  }

  /** The statement's counts and currency follow its rows. */
  private async syncStatement(tx: OrgTransaction, statementId: string) {
    const [rows, currencies] = await Promise.all([
      tx.bankTransaction.count({ where: { statementId } }),
      tx.bankTransaction.findMany({
        where: { statementId },
        distinct: ['currency'],
        select: { currency: true },
      }),
    ]);
    await tx.bankStatement.updateMany({
      where: { id: statementId },
      data: {
        rowCount: rows,
        importedRows: rows,
        currency: currencies.length === 1 ? currencies[0].currency : null,
      },
    });
  }
}

const columns = (row: ManualRow) => ({
  txnDate: new Date(`${row.txnDate}T00:00:00Z`),
  description: row.description || null,
  reference: row.reference || null,
  debit: row.debit,
  credit: row.credit,
  signedAmount: row.signedAmount,
  currency: row.currency,
});

/** What the person typed, kept as the row's source data. */
const typed = (dto: UpdateManualTransactionDto): Prisma.InputJsonObject => ({
  txnDate: dto.txnDate,
  direction: dto.direction,
  amount: dto.amount,
  ...(dto.currency && { currency: dto.currency }),
  ...(dto.description && { description: dto.description }),
  ...(dto.reference && { reference: dto.reference }),
  ...(dto.externalTxnId && { externalTxnId: dto.externalTxnId }),
});

const auditShape = (
  row: Pick<
    ManualRow,
    | 'txnDate'
    | 'description'
    | 'reference'
    | 'externalTxnId'
    | 'signedAmount'
    | 'currency'
  >,
  statementId: string,
) => ({
  statementId,
  txnDate: row.txnDate,
  signedAmount: row.signedAmount,
  currency: row.currency,
  description: row.description,
  reference: row.reference,
  externalTxnId: row.externalTxnId,
});
