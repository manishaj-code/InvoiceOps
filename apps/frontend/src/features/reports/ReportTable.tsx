import { Sigma } from 'lucide-react';
import { Link } from 'react-router';
import { StatCard } from '@/components/app/StatCard';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ReportColumn, ReportPreview, ReportRow } from '@/types/reports';
import { enumLabel, formatAmount, formatDate, formatMoney } from '@/utils/format';

/** Columns holding enum values, shown as words. */
const ENUM_COLUMNS = new Set([
  'status',
  'approvalStatus',
  'paymentStatus',
  'decision',
  'kind',
  'method',
  'state',
]);

/** Where the first naming column of each report leads; the row `id` names the record. */
const LINKS: Record<string, { column: string; to: string }> = {
  invoices: { column: 'invoiceNumber', to: '/invoices' },
  duplicates: { column: 'invoiceNumber', to: '/invoices' },
  outstanding: { column: 'invoiceNumber', to: '/invoices' },
  paid: { column: 'invoiceNumber', to: '/invoices' },
  unpaid: { column: 'invoiceNumber', to: '/invoices' },
  vendors: { column: 'vendor', to: '/vendors' },
  payments: { column: 'paymentNumber', to: '/payments' },
  reconciliation: { column: 'statement', to: '/reconciliation' },
  unmatched: { column: 'statement', to: '/reconciliation' },
};

const isNumeric = (column: ReportColumn) => column.type === 'money' || column.type === 'number';

function display(column: ReportColumn, row: ReportRow, locale: string): string {
  const value = row[column.key];
  if (value === null || value === undefined) return '—';
  const text = String(value);
  if (column.type === 'date') return formatDate(text, locale);
  if (column.type === 'money' && typeof row.currency === 'string') {
    return formatMoney(text, row.currency, locale);
  }
  return ENUM_COLUMNS.has(column.key) ? enumLabel(text) : text;
}

export function ReportTable({ report, locale }: { report: ReportPreview; locale: string }) {
  const link = LINKS[report.type];
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {report.columns.map((column) => (
            <TableHead key={column.key} className={isNumeric(column) ? 'text-right' : undefined}>
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {report.rows.map((row, index) => (
          // A report can list one record twice, so the position is part of the key.
          <TableRow key={`${row.id}-${index}`}>
            {report.columns.map((column) => (
              <TableCell
                key={column.key}
                className={isNumeric(column) ? 'text-right tabular-nums' : undefined}
              >
                {link?.column === column.key && row.id ? (
                  <Link to={`${link.to}/${row.id}`} className="text-primary hover:underline">
                    {display(column, row, locale)}
                  </Link>
                ) : (
                  display(column, row, locale)
                )}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function ReportTotals({ report, locale }: { report: ReportPreview; locale: string }) {
  if (!report.totals.length) return null;
  const labels = new Map(report.columns.map((column) => [column.key, column.label]));
  return (
    <section aria-label="Totals" className="space-y-2">
      <h2 className="text-sm font-medium text-muted-foreground">Totals across all rows</h2>
      {report.totals.map(({ currency, values }) => (
        <div key={currency ?? ''} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Object.entries(values).map(([key, value]) => (
            <StatCard
              key={key}
              icon={Sigma}
              label={labels.get(key) ?? key}
              value={formatAmount(value, currency, locale)}
              caption={currency ?? 'No currency'}
            />
          ))}
        </div>
      ))}
    </section>
  );
}