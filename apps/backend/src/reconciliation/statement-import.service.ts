// Preview and import of a bank statement CSV (docs/16 Import). An import is one
// transaction; rows already held from an earlier file are reported, not repeated.
import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/auth/auth-user';
import { AppException } from '../common/exceptions/app.exception';
import type { RequestContext } from '../common/http/request-context';
import { MONEY_TRANSACTION } from '../payments/row-locks.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrgTransaction, TenantPrisma } from '../prisma/tenant-prisma';
import { sanitizeFileName } from '../invoices/upload/file-validation';
import { StorageService } from '../storage/storage.service';
import { CsvFile, MAX_CSV_BYTES, readCsv } from './csv/csv-file';
import {
  columnsFor,
  ColumnMapping,
  detectDateFormat,
  parseColumnMapping,
  SuggestedMapping,
} from './csv/mapping';
import { BankRow, RowError, toBankRows } from './csv/rows';
import type {
  ImportStatementDto,
  PreviewStatementDto,
} from './dto/reconciliation.dto';
import { statementView } from './reconciliation.views';

export interface StatementUpload {
  originalName: string;
  size: number;
  /** Empty when the file exceeded the size limit and was discarded. */
  buffer: Buffer;
}

const SAMPLE_ROWS = 10;
const MAX_REPORTED_ERRORS = 100;
const INSERT_CHUNK = 1000;

interface Opened {
  fileName: string;
  sha256: string;
  csv: CsvFile;
}

@Injectable()
export class StatementImportService {
  private readonly logger = new Logger(StatementImportService.name);

  constructor(
    private readonly tenant: TenantPrisma,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** Parses only; nothing is stored. */
  async preview(
    user: AuthUser,
    file: StatementUpload | undefined,
    dto: PreviewStatementDto,
  ) {
    const { fileName, sha256, csv } = this.open(file);
    const existing = await this.tenant
      .forOrg(user.organizationId)
      .bankStatement.findFirst({ where: { sha256 }, select: { id: true } });

    const columns = columnsFor(csv.headers);
    const dates = columns.date
      ? csv.records.map((r) => r.cells[columns.date!])
      : [];
    const suggestedMapping: SuggestedMapping = {
      ...columns,
      // Debit/credit columns say the direction themselves; one column does not.
      ...(columns.debit || columns.credit
        ? { amount: undefined }
        : { amountSignMeaning: 'negative_is_debit' as const }),
      dateFormat: detectDateFormat(dates),
    };

    let mapping: ColumnMapping | null = null;
    if (dto.columnMapping) {
      mapping = parseColumnMapping(dto.columnMapping, csv.headers);
    } else {
      try {
        mapping = parseColumnMapping(suggestedMapping, csv.headers);
      } catch (error) {
        // An incomplete suggestion just means the person has to finish it.
        if (!(error instanceof AppException)) throw error;
      }
    }
    const result = mapping
      ? await this.read(user.organizationId, csv, mapping, dto.accountLabel)
      : null;
    return {
      fileName,
      headers: csv.headers,
      rowCount: csv.records.length,
      suggestedMapping,
      sample: csv.records.slice(0, SAMPLE_ROWS),
      parsed:
        result?.rows.slice(0, SAMPLE_ROWS).map((row) => ({
          rowNumber: row.rowNumber,
          txnDate: row.txnDate,
          description: row.description,
          reference: row.reference,
          signedAmount: row.signedAmount,
          currency: row.currency,
        })) ?? [],
      validRows: result?.rows.length ?? null,
      errorCount: result?.errors.length ?? null,
      errors: result?.errors.slice(0, MAX_REPORTED_ERRORS) ?? [],
      alreadyImportedStatementId: existing?.id ?? null,
    };
  }

  async import(
    user: AuthUser,
    file: StatementUpload | undefined,
    dto: ImportStatementDto,
    context: RequestContext,
  ) {
    const { organizationId, userId } = user;
    const { fileName, sha256, csv } = this.open(file);
    const mapping = parseColumnMapping(dto.columnMapping, csv.headers);
    const accountLabel = dto.accountLabel ?? '';
    const { rows, errors } = await this.read(
      organizationId,
      csv,
      mapping,
      accountLabel,
    );
    if (!rows.length) {
      throw new AppException(
        'VALIDATION_FAILED',
        'No row could be read with this mapping',
        {
          errors: errors.slice(0, MAX_REPORTED_ERRORS),
        },
      );
    }
    await this.assertNewFile(this.tenant.forOrg(organizationId), sha256);

    const statementId = randomUUID();
    const storageKey = `org/${organizationId}/bank/${statementId}/${sha256}`;
    await this.storage.put(storageKey, file!.buffer, 'text/csv');
    try {
      return await this.tenant
        .forOrg(organizationId)
        .$transaction(async (tx) => {
          // Two imports at once must not both find the same row missing.
          const key = `bank-import:${organizationId}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
          await this.assertNewFile(tx, sha256);
          const { fresh, duplicates } = await this.dedupe(tx, rows);
          const skipped = [...errors, ...duplicates].sort(
            (a, b) => a.rowNumber - b.rowNumber,
          );
          const currencies = new Set(rows.map((row) => row.currency));
          const statement = await tx.bankStatement.create({
            data: {
              id: statementId,
              organizationId,
              fileName,
              storageKey,
              sha256,
              accountLabel: accountLabel || null,
              currency: currencies.size === 1 ? rows[0].currency : null,
              columnMapping: mapping as Prisma.InputJsonValue,
              rowCount: csv.records.length,
              importedRows: fresh.length,
              skippedRows: skipped.length,
              importErrors: skipped as unknown as Prisma.InputJsonValue,
              importedById: userId,
            },
          });
          for (let from = 0; from < fresh.length; from += INSERT_CHUNK) {
            await tx.bankTransaction.createMany({
              data: fresh.slice(from, from + INSERT_CHUNK).map((row) => ({
                organizationId,
                statementId,
                externalTxnId: row.externalTxnId,
                rowFingerprint: row.rowFingerprint,
                rowNumber: row.rowNumber,
                txnDate: new Date(`${row.txnDate}T00:00:00Z`),
                description: row.description || null,
                reference: row.reference || null,
                debit: row.debit,
                credit: row.credit,
                signedAmount: row.signedAmount,
                currency: row.currency,
                rawRow: row.rawRow,
              })),
            });
          }
          await this.audit.log(
            {
              organizationId,
              actorId: userId,
              action: 'bank.import',
              entityType: 'BankStatement',
              entityId: statementId,
              after: {
                fileName,
                rowCount: csv.records.length,
                importedRows: fresh.length,
                skippedRows: skipped.length,
              },
              correlationId: context.requestId,
              ip: context.ip,
            },
            tx,
          );
          return { ...statementView(statement), skipped };
        }, MONEY_TRANSACTION);
    } catch (error) {
      await this.storage
        .delete([storageKey])
        .catch(() =>
          this.logger.warn(`Orphaned statement object ${storageKey}`),
        );
      throw error;
    }
  }

  private open(file: StatementUpload | undefined): Opened {
    if (!file || file.size === 0) {
      throw new AppException('VALIDATION_FAILED', 'Choose a CSV file');
    }
    if (file.size > MAX_CSV_BYTES) {
      throw new AppException(
        'PAYLOAD_TOO_LARGE',
        'The file is larger than 5 MB',
      );
    }
    const fileName = sanitizeFileName(file.originalName);
    if (!fileName.toLowerCase().endsWith('.csv')) {
      throw new AppException(
        'UNSUPPORTED_MEDIA_TYPE',
        'Only CSV files are accepted',
      );
    }
    return {
      fileName,
      sha256: createHash('sha256').update(file.buffer).digest('hex'),
      csv: readCsv(file.buffer),
    };
  }

  private async read(
    organizationId: string,
    csv: CsvFile,
    mapping: ColumnMapping,
    accountLabel = '',
  ): Promise<{ rows: BankRow[]; errors: RowError[] }> {
    const { baseCurrency } = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { baseCurrency: true },
    });
    return toBankRows(csv.records, mapping, {
      currency: baseCurrency,
      accountLabel,
    });
  }

  private async assertNewFile(
    db: Pick<OrgTransaction, 'bankStatement'>,
    sha256: string,
  ): Promise<void> {
    const earlier = await db.bankStatement.findFirst({
      where: { sha256 },
      select: { id: true },
    });
    if (earlier) {
      throw new AppException(
        'IMPORT_DUPLICATE_FILE',
        'This file has already been imported',
        {
          statementId: earlier.id,
        },
      );
    }
  }

  private async dedupe(tx: OrgTransaction, rows: BankRow[]) {
    const ids = rows.flatMap((row) =>
      row.externalTxnId ? [row.externalTxnId] : [],
    );
    const held = await tx.bankTransaction.findMany({
      where: {
        OR: [
          { externalTxnId: { in: ids } },
          { rowFingerprint: { in: rows.map((row) => row.rowFingerprint) } },
        ],
      },
      select: { externalTxnId: true, rowFingerprint: true },
    });
    const seenIds = new Set(held.map((row) => row.externalTxnId));
    const seenPrints = new Set(held.map((row) => row.rowFingerprint));
    const fresh: BankRow[] = [];
    const duplicates: RowError[] = [];
    for (const row of rows) {
      const byId = row.externalTxnId !== null && seenIds.has(row.externalTxnId);
      if (byId || seenPrints.has(row.rowFingerprint)) {
        duplicates.push({
          rowNumber: row.rowNumber,
          reason: byId
            ? `Transaction ${row.externalTxnId} is already imported`
            : 'This row is already imported',
        });
        continue;
      }
      if (row.externalTxnId) seenIds.add(row.externalTxnId);
      seenPrints.add(row.rowFingerprint);
      fresh.push(row);
    }
    return { fresh, duplicates };
  }
}
