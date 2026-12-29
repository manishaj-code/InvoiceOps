import { StatusChip } from '@/components/app/StatusChip';
import type { InvoiceSummary } from '@/types/invoices';

/** Tells the confirmed copy apart from the original it duplicates. */
export function DuplicateBadge({ duplicates }: { duplicates: InvoiceSummary['duplicates'] }) {
  if (duplicates.confirmed > 0) return <StatusChip label="Duplicate" tone="danger" />;
  if (duplicates.pending > 0) return <StatusChip label="Possible duplicate" tone="warning" />;
  if (duplicates.copies > 0) return <StatusChip label="Has duplicate copy" tone="neutral" />;
  return null;
}
