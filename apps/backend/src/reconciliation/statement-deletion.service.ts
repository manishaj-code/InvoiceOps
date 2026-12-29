// Removing an imported statement that has no confirmed match. A confirmed match
// is a financial decision, so the statement stays until each one is reversed;
// everything else (suggestions, rejections, run records) is only working data.
import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { MONEY_TRANSACTION, RowLocks } from '../payments/row-locks.service';
import { TenantPrisma } from '../prisma/tenant-prisma';
import { StorageService } from '../storage/storage.service';
import { statementNotFound } from './reconciliation.errors';

@Injectable()
export class StatementDeletionService {
  private readonly logger = new Logger(StatementDeletionService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly locks: RowLocks,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async delete(
    user: AuthUser,
    statementId: string,
    context: RequestContext,
  ): Promise<{ statementId: string; deletedRows: number }> {
    const { organizationId, userId } = user;
    const removed = await this.tenant
      .forOrg(organizationId)
      .$transaction(async (tx) => {
        const statement = await tx.bankStatement.findFirst({
          where: { id: statementId },
        });
        if (!statement) throw statementNotFound();

        const ids = (
          await tx.bankTransaction.findMany({
            where: { statementId },
            select: { id: true },
          })
        ).map((row) => row.id);
        // A confirm on one of these rows waits until the delete has finished.
        if (ids.length)
          await this.locks.bankTransactions(tx, organizationId, ids);

        const confirmed = await tx.reconciliationMatch.count({
          where: { bankTransactionId: { in: ids }, status: 'CONFIRMED' },
        });
        if (confirmed) {
          throw new AppException(
            'CONFLICT',
            `${confirmed} bank row(s) have a confirmed match. Reverse them before deleting this statement`,
            { confirmedMatches: confirmed },
          );
        }

        const matches = await tx.reconciliationMatch.deleteMany({
          where: { bankTransactionId: { in: ids } },
        });
        await tx.reconciliation.deleteMany({ where: { statementId } });
        await tx.bankTransaction.deleteMany({ where: { statementId } });
        await tx.bankStatement.deleteMany({ where: { id: statementId } });

        await this.audit.log(
          {
            organizationId,
            actorId: userId,
            action: 'bank.statement_deleted',
            entityType: 'BankStatement',
            entityId: statementId,
            before: {
              fileName: statement.fileName,
              source: statement.source,
              importedRows: statement.importedRows,
              sha256: statement.sha256,
            },
            after: {
              deletedRows: ids.length,
              discardedMatches: matches.count,
            },
            correlationId: context.requestId,
            ip: context.ip,
          },
          tx,
        );
        return { storageKey: statement.storageKey, deletedRows: ids.length };
      }, MONEY_TRANSACTION);

    // The database is the record; a leftover file only wastes space. A manual
    // statement never had a file.
    const { storageKey } = removed;
    if (storageKey) {
      await this.storage
        .delete([storageKey])
        .catch(() =>
          this.logger.warn(`Orphaned statement object ${storageKey}`),
        );
    }
    return { statementId, deletedRows: removed.deletedRows };
  }
}
