import { Link } from 'react-router';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { InvoiceSummary } from '@/types/invoices';
import type { DuplicateMatch } from '@/types/review';
import { enumLabel, formatAmount, formatDate } from '@/utils/format';
import { useDecideDuplicate, useDuplicates } from './api';

const DECISIONS = {
  PENDING: 'Awaiting a decision',
  CONFIRMED_DUPLICATE: 'Confirmed duplicate',
  DISMISSED: 'Dismissed: not a duplicate',
};

function rows(invoice: InvoiceSummary, locale: string): [string, string | null][] {
  const { totalAmount, currency } = invoice;
  return [
    ['Invoice number', invoice.invoiceNumber],
    ['Vendor', invoice.vendor?.name ?? null],
    ['Invoice date', invoice.invoiceDate && formatDate(invoice.invoiceDate, locale)],
    [
      'Total',
      totalAmount ? formatAmount(totalAmount, currency, locale) : totalAmount,
    ],
    ['File', invoice.fileName],
    ['Status', enumLabel(invoice.displayStatus)],
  ];
}

/**
 * One invoice can match another in several ways (same file, same number), each
 * recorded on its own. They are shown together, and one decision answers all.
 */
function byMatchedInvoice(matches: DuplicateMatch[]): DuplicateMatch[][] {
  const groups = new Map<string, DuplicateMatch[]>();
  for (const match of matches) {
    groups.set(match.matched.id, [...(groups.get(match.matched.id) ?? []), match]);
  }
  return [...groups.values()];
}

function Match({
  matches,
  invoice,
  locale,
  mayDecide,
}: {
  matches: DuplicateMatch[];
  invoice: InvoiceSummary;
  locale: string;
  mayDecide: boolean;
}) {
  const decide = useDecideDuplicate();
  // Strongest first, as the server sends them.
  const [match] = matches;
  const reasons = [...new Set(matches.flatMap((m) => m.reasons.map((r) => r.detail)))];
  const other = rows(match.matched, locale);
  return (
    <li className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-medium">
        Duplicate of {match.matched.fileName} · similarity {Math.round(Number(match.score) * 100)}% ·{' '}
        {DECISIONS[match.decision]}
      </p>
      <p className="text-sm">
        Matched as: {matches.map((m) => enumLabel(m.kind)).join(', ')}
      </p>
      <p className="text-xs text-muted-foreground">
        This invoice is the {match.isNewer ? 'newer' : 'older'} of the two.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Value</TableHead>
            <TableHead>This invoice</TableHead>
            <TableHead>
              <Link to={`/invoices/${match.matched.id}`} className="text-primary hover:underline">
                Matched invoice
              </Link>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows(invoice, locale).map(([label, value], index) => (
            <TableRow key={label}>
              <TableHead scope="row">{label}</TableHead>
              <TableCell className="break-all whitespace-normal">{value ?? '—'}</TableCell>
              <TableCell className="break-all whitespace-normal">{other[index][1] ?? '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ul aria-label="Reasons" className="list-disc pl-5 text-sm">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {mayDecide && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="destructive"
            disabled={decide.isPending || match.decision === 'CONFIRMED_DUPLICATE'}
            onClick={() => decide.mutate({ id: match.id, decision: 'CONFIRMED_DUPLICATE' })}
          >
            Confirm duplicate
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={decide.isPending || match.decision === 'DISMISSED'}
            onClick={() => decide.mutate({ id: match.id, decision: 'DISMISSED' })}
          >
            Not a duplicate
          </Button>
        </div>
      )}
    </li>
  );
}

export function DuplicatePanel({
  invoice,
  locale,
  mayDecide,
}: {
  invoice: InvoiceSummary;
  locale: string;
  mayDecide: boolean;
}) {
  const { data, error, refetch } = useDuplicates(invoice.id, invoice.processingStatus);
  if (!data) {
    return error ? (
      <ErrorState error={error} onRetry={() => void refetch()} />
    ) : (
      <LoadingState label="Loading duplicate matches" />
    );
  }
  if (data.length === 0) {
    return <p className="text-sm text-muted-foreground">No possible duplicates were found.</p>;
  }
  return (
    <ul className="space-y-3">
      {byMatchedInvoice(data).map((matches) => (
        <Match
          key={matches[0].matched.id}
          matches={matches}
          invoice={invoice}
          locale={locale}
          mayDecide={mayDecide}
        />
      ))}
    </ul>
  );
}
