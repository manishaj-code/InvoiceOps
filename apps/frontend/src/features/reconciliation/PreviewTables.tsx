import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { RowError, StatementPreview } from '@/types/reconciliation';
import { formatMoney } from '@/utils/format';

export function SampleTable({ preview }: { preview: StatementPreview }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table aria-label="First rows of the file">
        <TableHeader>
          <TableRow>
            {preview.headers.map((header) => (
              <TableHead key={header}>{header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {preview.sample.map((row) => (
            <TableRow key={row.rowNumber}>
              {preview.headers.map((header) => (
                <TableCell key={header}>{row.cells[header]}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function ParsedTable({ preview, locale }: { preview: StatementPreview; locale: string }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table aria-label="Rows as they will be imported">
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Reference</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {preview.parsed.map((row) => (
            <TableRow key={row.rowNumber}>
              <TableCell>{row.txnDate}</TableCell>
              <TableCell>{row.description}</TableCell>
              <TableCell>{row.reference}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatMoney(row.signedAmount, row.currency, locale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function RowErrors({
  title,
  errors,
  description,
}: {
  title: string;
  errors: RowError[];
  description?: string;
}) {
  if (!errors.length) return null;
  return (
    <div className="space-y-1">
      <h3 className="font-semibold">{title}</h3>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <ul className="max-h-48 overflow-y-auto text-sm text-muted-foreground">
        {errors.map((error) => (
          <li key={error.rowNumber}>
            Row {error.rowNumber}: {error.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}
