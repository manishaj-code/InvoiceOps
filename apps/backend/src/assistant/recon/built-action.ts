// What every reconciliation action hands to the confirmation, and the wording they share.
import { AppException } from '../../common/exceptions/app.exception';
import type { RequestContext } from '../../common/http/request-context';
import type { ReconConfirmationView, TransactionCardRow } from './recon.types';

export interface ReconTarget {
  statementId: string;
  transactionId?: string;
  matchId?: string;
  paymentId?: string;
  invoiceId?: string;
  /** Several invoices: one payment split across them, in this order. */
  invoiceIds?: string[];
}

export interface BuiltAction {
  view: Pick<
    ReconConfirmationView,
    'title' | 'details' | 'effect' | 'warnings' | 'reasonRequired'
  >;
  /** Everything the person is shown; a change makes the confirmation stale. */
  state: unknown;
  /** Rows a bulk action covers. */
  rows?: number;
  execute: (
    key: string,
    reason: string,
    context: RequestContext,
  ) => Promise<unknown>;
}

export const unavailable = () =>
  new AppException(
    'CONFLICT',
    'That is no longer open for this bank row. Ask again to see its current state',
  );

export const rowDetails = (row: TransactionCardRow) => [
  { label: 'Bank row', value: `${row.date} ${row.description}`.trim() },
  { label: 'Bank amount', value: `${row.amount} ${row.currency}` },
];
