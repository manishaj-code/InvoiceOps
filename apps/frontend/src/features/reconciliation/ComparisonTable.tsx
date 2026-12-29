import { Link } from 'react-router';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { BankTransaction, Match, MatchedInvoice } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { amountDifference } from './presentation';

interface Line {
  field: string;
  bank: React.ReactNode;
  payment: React.ReactNode;
  invoice: React.ReactNode;
  result: string;
  agrees: boolean;
}

/** In a narrow panel each field is a block, its values labelled one under the other. */
const STACKED =
  'whitespace-normal @max-lg:flex @max-lg:justify-between @max-lg:gap-3 @max-lg:py-1 @max-lg:text-right @max-lg:before:text-left @max-lg:before:text-muted-foreground @max-lg:before:content-[attr(data-label)]';

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** The bank row, the payment and its invoices side by side, field by field. */
export function ComparisonTable({
  txn,
  match,
  locale,
}: {
  txn: BankTransaction;
  match: Match;
  locale: string;
}) {
  const { payment } = match;
  if (!payment) return null;
  const money = (value: string) => formatMoney(value, txn.currency, locale);
  const date = (value: string | null) => (value ? formatDate(value, locale) : '—');
  const hit = (signal: string) =>
    match.reasons.some((reason) => reason.signal === signal && reason.matched);
  const each = (render: (invoice: MatchedInvoice) => React.ReactNode) =>
    payment.invoices.length
      ? payment.invoices.map((invoice) => <div key={invoice.id}>{render(invoice)}</div>)
      : 'Not applied to an invoice';

  const open = match.status === 'SUGGESTED';
  const difference = amountDifference(txn, match);
  const gap = days(txn.txnDate, payment.paymentDate);
  // A decided match is compared by what it linked, not by today's open amounts.
  const amountResult = open
    ? difference === null
      ? 'Same open amount'
      : difference.startsWith('-')
        ? `Bank is ${money(difference.slice(1))} more`
        : `Bank is ${money(difference)} less`
    : match.matchedAmount
      ? `${money(match.matchedAmount)} ${match.status === 'REVERSED' ? 'was ' : ''}linked`
      : 'Not linked';

  const lines: Line[] = [
    {
      field: 'Amount',
      bank: money(txn.signedAmount.replace('-', '')),
      payment: money(payment.amount),
      invoice: each((i) => (
        <>
          {i.totalAmount ? money(i.totalAmount) : '—'}
          <span className="block text-xs text-muted-foreground">
            {money(i.allocatedAmount)} applied
          </span>
        </>
      )),
      result: amountResult,
      agrees: open ? difference === null : Boolean(match.matchedAmount),
    },
    {
      field: 'Date',
      bank: date(txn.txnDate),
      payment: date(payment.paymentDate),
      invoice: each((i) => (
        <>
          {date(i.invoiceDate)}
          {i.dueDate && (
            <span className="block text-xs text-muted-foreground">due {date(i.dueDate)}</span>
          )}
        </>
      )),
      result: gap === 0 ? 'Same day' : `${gap} day(s) apart`,
      agrees: hit('date'),
    },
    {
      field: 'Reference',
      bank: txn.reference ?? '—',
      payment: payment.reference ?? '—',
      invoice: '—',
      result: hit('reference') ? 'Found in bank text' : 'Not found',
      agrees: hit('reference'),
    },
    {
      field: 'Vendor',
      bank: txn.description ?? '—',
      payment: payment.vendorName ?? '—',
      invoice: '—',
      result: hit('vendor') ? 'Named in bank text' : 'Not named',
      agrees: hit('vendor'),
    },
    {
      field: 'Invoice number',
      bank: txn.description ?? '—',
      payment: payment.paymentNumber,
      invoice: each((i) => (
        <Link className="text-primary hover:underline" to={`/invoices/${i.id}`}>
          Invoice {i.invoiceNumber ?? 'without number'}
        </Link>
      )),
      result: hit('invoiceNumber') ? 'Found in bank text' : 'Not found',
      agrees: hit('invoiceNumber'),
    },
  ];

  return (
    <div className="@container overflow-x-auto rounded-lg border">
      <Table aria-label={`Comparison with ${payment.paymentNumber}`}>
        <TableHeader className="@max-lg:sr-only">
          <TableRow>
            <TableHead>Field</TableHead>
            <TableHead>Bank transaction</TableHead>
            <TableHead>Payment</TableHead>
            <TableHead>Invoice</TableHead>
            <TableHead>Result</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.field} className="@max-lg:block @max-lg:py-1">
              <TableHead scope="row" className="@max-lg:block @max-lg:h-auto @max-lg:py-1">
                {line.field}
              </TableHead>
              <TableCell data-label="Bank transaction" className={`${STACKED} tabular-nums`}>
                <div>{line.bank}</div>
              </TableCell>
              <TableCell data-label="Payment" className={`${STACKED} tabular-nums`}>
                <div>{line.payment}</div>
              </TableCell>
              <TableCell data-label="Invoice" className={`${STACKED} tabular-nums`}>
                <div>{line.invoice}</div>
              </TableCell>
              <TableCell
                data-label="Result"
                className={`${STACKED} ${
                  line.agrees ? 'font-medium text-primary' : 'text-muted-foreground'
                }`}
              >
                {line.result}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
