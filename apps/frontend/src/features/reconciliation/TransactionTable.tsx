import { ChevronRight } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { StatusChip } from '@/components/app/StatusChip';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { BankTransaction } from '@/types/reconciliation';
import { enumLabel, formatDate, formatMoney } from '@/utils/format';
import { bestSuggestion, FINDINGS, stateTone } from './presentation';

/** What the row is, and the payment and invoice it is compared with. */
function Result({ txn }: { txn: BankTransaction }) {
  const match =
    txn.matches.find((m) => m.status === 'CONFIRMED') ?? bestSuggestion(txn);
  const payment = match?.payment;
  const invoices = payment?.invoices.flatMap((i) => i.invoiceNumber ?? []) ?? [];
  if (!txn.finding) return <span aria-label="No finding">—</span>;
  return (
    <div className="space-y-0.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusChip
          tone={FINDINGS[txn.finding.code].tone}
          label={FINDINGS[txn.finding.code].label}
        />
        {match?.status === 'SUGGESTED' && (
          <span className="text-xs text-muted-foreground tabular-nums">
            score {Math.round(Number(match.score))} of 100
          </span>
        )}
      </div>
      {txn.finding.code === 'UNMATCHED' && (
        <p className="line-clamp-2 text-xs text-muted-foreground" title={txn.finding.reason}>
          {txn.finding.reason}
        </p>
      )}
      {payment && (
        <p className="text-xs text-muted-foreground">
          {payment.paymentNumber}
          {payment.vendorName && ` · ${payment.vendorName}`}
          {invoices.length > 0 && ` · invoice ${invoices.join(', ')}`}
        </p>
      )}
    </div>
  );
}

/**
 * The statement's rows, compact enough to sit beside the open row. When a row
 * has focus, Up and Down move to the next one.
 */
export function TransactionTable({
  transactions,
  selectedId,
  onSelect,
  locale,
  openFollowsFocus,
}: {
  transactions: BankTransaction[];
  selectedId: string;
  onSelect: (id: string) => void;
  locale: string;
  /** False where opening a row covers the list: arrows then only move focus. */
  openFollowsFocus: boolean;
}) {
  const move = (event: KeyboardEvent<HTMLTableRowElement>, index: number) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const next = transactions[index + step];
    if (!next) return;
    event.preventDefault();
    if (openFollowsFocus) onSelect(next.id);
    event.currentTarget.parentElement
      ?.querySelector<HTMLTableRowElement>(`tr[data-txn="${next.id}"]`)
      ?.focus();
  };
  const toggle = (id: string) => onSelect(id === selectedId ? '' : id);

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table aria-label="Bank transactions">
        <TableHeader>
          <TableRow>
            <TableHead>Bank transaction</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="w-8 px-1">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transactions.map((txn, index) => {
            const open = txn.id === selectedId;
            return (
              <TableRow
                key={txn.id}
                tabIndex={0}
                data-txn={txn.id}
                aria-selected={open}
                data-state={open ? 'selected' : undefined}
                className="cursor-pointer align-top"
                onClick={() => toggle(txn.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && event.target === event.currentTarget) toggle(txn.id);
                  else move(event, index);
                }}
              >
                <TableCell className="space-y-1 whitespace-normal">
                  <div>
                    <p className="break-words">{txn.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(txn.txnDate, locale)}
                      {txn.reference && ` · ${txn.reference}`}
                    </p>
                  </div>
                  <Result txn={txn} />
                </TableCell>
                <TableCell className="space-y-1 text-right align-top tabular-nums">
                  <p className="font-medium">
                    {formatMoney(txn.signedAmount, txn.currency, locale)}
                  </p>
                  <StatusChip tone={stateTone(txn.reconState)} label={enumLabel(txn.reconState)} />
                  {txn.finding?.difference && (
                    <p className="text-xs text-muted-foreground">
                      Difference {formatMoney(txn.finding.difference, txn.currency, locale)}
                    </p>
                  )}
                </TableCell>
                <TableCell className="px-1 align-middle">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Review row ${txn.rowNumber}`}
                    aria-expanded={open}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle(txn.id);
                    }}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
