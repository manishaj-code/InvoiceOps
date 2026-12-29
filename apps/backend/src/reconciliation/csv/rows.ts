// CSV records → bank transactions, with a reason for every row left out.
import { Money } from '../../common/money/money';
import { externalIdFingerprint, rowFingerprint } from '../row-fingerprint';
import type { ColumnField, ColumnMapping } from './mapping';
import { parseBankAmount, parseBankDate } from './values';

export interface CsvRecord {
  /** 1-based position among the data rows. */
  rowNumber: number;
  cells: Record<string, string>;
}

export interface BankRow {
  rowNumber: number;
  txnDate: string;
  description: string;
  reference: string;
  externalTxnId: string | null;
  /** Unsigned decimal strings, as the database stores them. */
  debit: string | null;
  credit: string | null;
  signedAmount: string;
  currency: string;
  rowFingerprint: string;
  rawRow: Record<string, string>;
}

export interface RowError {
  rowNumber: number;
  reason: string;
}

class RowRejected extends Error {}

const reject = (reason: string): never => {
  throw new RowRejected(reason);
};

function amountOf(text: string, label: string): Money {
  return parseBankAmount(text) ?? reject(`${label} "${text}" is not an amount`);
}

function signedAmount(
  cell: (field: ColumnField) => string,
  mapping: ColumnMapping,
): Money {
  if (mapping.amount) {
    const text = cell('amount');
    if (!text) reject('The amount is empty');
    const amount = amountOf(text, 'Amount');
    return mapping.amountSignMeaning === 'positive_is_debit'
      ? Money.zero().sub(amount)
      : amount;
  }
  const side = (field: 'debit' | 'credit') => {
    const text = cell(field);
    const amount = text ? amountOf(text, field) : Money.zero();
    if (amount.cmp(Money.zero()) < 0)
      reject(`The ${field} column must not be negative`);
    return amount;
  };
  const debit = side('debit');
  const credit = side('credit');
  if (!debit.eq(Money.zero()) && !credit.eq(Money.zero())) {
    reject('The row has both a debit and a credit');
  }
  return credit.sub(debit);
}

export function toBankRows(
  records: CsvRecord[],
  mapping: ColumnMapping,
  defaults: { currency: string; accountLabel: string },
): { rows: BankRow[]; errors: RowError[] } {
  const rows: BankRow[] = [];
  const errors: RowError[] = [];
  const occurrences = new Map<string, number>();

  for (const record of records) {
    const cell = (field: ColumnField) =>
      (mapping[field] ? (record.cells[mapping[field]] ?? '') : '').trim();
    try {
      const dateText = cell('date');
      const txnDate =
        parseBankDate(dateText, mapping.dateFormat) ??
        reject(`Date "${dateText}" is not a ${mapping.dateFormat} date`);
      const signed = signedAmount(cell, mapping);
      if (signed.eq(Money.zero())) reject('The amount is zero');
      const currency =
        cell('currency').toUpperCase() ||
        mapping.defaultCurrency ||
        defaults.currency;
      if (!/^[A-Z]{3}$/.test(currency))
        reject(`Currency "${currency}" is not a code`);

      const description = cell('description');
      const reference = cell('reference');
      const externalTxnId = cell('externalTxnId') || null;
      const outgoing = signed.cmp(Money.zero()) < 0;
      const size = (outgoing ? Money.zero().sub(signed) : signed).toString();
      const identity = {
        date: txnDate,
        signedAmount: signed.toString(),
        currency,
        description,
        reference,
        accountLabel: defaults.accountLabel,
      };
      const base = rowFingerprint({ ...identity, occurrence: 0 });
      const occurrence = occurrences.get(base) ?? 0;
      occurrences.set(base, occurrence + 1);

      rows.push({
        rowNumber: record.rowNumber,
        txnDate,
        description,
        reference,
        externalTxnId,
        debit: outgoing ? size : null,
        credit: outgoing ? null : size,
        signedAmount: signed.toString(),
        currency,
        rowFingerprint: externalTxnId
          ? externalIdFingerprint(externalTxnId)
          : rowFingerprint({ ...identity, occurrence }),
        rawRow: record.cells,
      });
    } catch (error) {
      if (!(error instanceof RowRejected)) throw error;
      errors.push({ rowNumber: record.rowNumber, reason: error.message });
    }
  }
  return { rows, errors };
}
