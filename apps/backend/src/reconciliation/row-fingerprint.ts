// Identity of a bank row without an external transaction id (docs/16 Import).
import { createHash } from 'node:crypto';

export interface FingerprintInput {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** Decimal string with 2 places; negative is money out. */
  signedAmount: string;
  currency: string;
  description: string;
  reference: string;
  accountLabel: string;
  /** 0 for the first identical row in a file, 1 for the next, and so on. */
  occurrence: number;
}

/**
 * A row with a bank transaction id is identified by that id alone, so two
 * transactions that merely look alike never collide.
 */
export function externalIdFingerprint(externalTxnId: string): string {
  return createHash('sha256').update(`external|${externalTxnId}`).digest('hex');
}

export function rowFingerprint(row: FingerprintInput): string {
  const description = row.description.trim().toLowerCase().replace(/\s+/g, ' ');
  const parts = [
    row.date,
    row.signedAmount,
    row.currency,
    description,
    row.reference.trim(),
    row.accountLabel.trim(),
    String(row.occurrence),
  ];
  return createHash('sha256').update(parts.join('|')).digest('hex');
}
