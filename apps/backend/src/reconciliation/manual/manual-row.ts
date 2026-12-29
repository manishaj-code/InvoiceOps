// A hand-typed bank row → the columns of a bank transaction. Pure, so the rules
// (a real date, a non-zero amount, the direction in the sign) are tested alone.
import { Money } from '../../common/money/money';
import { AppException } from '../../common/exceptions/app.exception';
import { parseBankDate } from '../csv/values';
import type { UpdateManualTransactionDto } from '../dto/manual-transaction.dto';
import { externalIdFingerprint, rowFingerprint } from '../row-fingerprint';

export interface ManualRow {
  txnDate: string;
  description: string;
  reference: string;
  externalTxnId: string | null;
  debit: string | null;
  credit: string | null;
  signedAmount: string;
  currency: string;
  /** Fingerprint of the nth identical row; 0 is the first. */
  fingerprint: (occurrence: number) => string;
}

const invalid = (message: string) =>
  new AppException('VALIDATION_FAILED', message);

export function toManualRow(
  input: UpdateManualTransactionDto,
  defaults: { currency: string; accountLabel: string },
): ManualRow {
  const txnDate = parseBankDate(input.txnDate, 'YYYY-MM-DD');
  if (!txnDate) throw invalid(`"${input.txnDate}" is not a real date`);
  const size = Money.parse(input.amount);
  if (size.eq(Money.zero())) throw invalid('The amount must not be zero');
  const outgoing = input.direction === 'DEBIT';
  const signed = outgoing ? Money.zero().sub(size) : size;
  const currency = input.currency || defaults.currency;
  const description = input.description ?? '';
  const reference = input.reference ?? '';
  const externalTxnId = input.externalTxnId || null;
  const identity = {
    date: txnDate,
    signedAmount: signed.toString(),
    currency,
    description,
    reference,
    accountLabel: defaults.accountLabel,
  };
  return {
    txnDate,
    description,
    reference,
    externalTxnId,
    debit: outgoing ? size.toString() : null,
    credit: outgoing ? null : size.toString(),
    signedAmount: signed.toString(),
    currency,
    // A bank id identifies the row alone, exactly as for imported rows.
    fingerprint: (occurrence) =>
      externalTxnId
        ? externalIdFingerprint(externalTxnId)
        : rowFingerprint({ ...identity, occurrence }),
  };
}
