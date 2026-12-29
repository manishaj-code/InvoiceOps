/**
 * The "Needs your action" cards. Each count comes from an API figure; a card whose
 * figure the API did not supply (or the role may not see) is left out, never zero.
 */
import {
  ArrowLeftRight,
  ClipboardCheck,
  Copy,
  FileSearch,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { Tone } from '@/components/app/status-tones';
import type { QueueCounts } from '@/types/approvals';
import type { DashboardFilterValues, DashboardSummary, DashboardTrends } from '@/types/dashboard';
import { invoicesHref } from './links';

export interface ActionItem {
  key: string;
  label: string;
  count: number;
  caption: string;
  /** Null when no list reproduces the count. */
  href: string | null;
  icon: LucideIcon;
  tone: Tone;
}

export function needsActionItems(
  filters: DashboardFilterValues,
  summary: DashboardSummary | undefined,
  trends: DashboardTrends | undefined,
  queues: QueueCounts | undefined,
): ActionItem[] {
  const items: ActionItem[] = [];

  // The queue is not narrowed by the dashboard filters, so its caption says so.
  if (queues?.approver != null) {
    items.push({
      key: 'approval',
      label: 'Waiting for approval',
      count: queues.approver,
      caption: 'All invoices, not filtered',
      href: '/reviews',
      icon: ClipboardCheck,
      tone: 'warning',
    });
  }
  if (summary) {
    items.push({
      key: 'review',
      label: 'Needs review',
      count: summary.pendingReview,
      caption: 'Extracted, waiting for a check',
      href: invoicesHref(filters, { displayStatus: 'NEEDS_REVIEW' }),
      icon: FileSearch,
      tone: 'warning',
    });
  }
  if (trends) {
    items.push({
      key: 'failed',
      label: 'Failed processing',
      count: trends.statusDistribution.find((row) => row.status === 'FAILED')?.count ?? 0,
      caption: 'Extraction did not finish',
      href: invoicesHref(filters, { displayStatus: 'FAILED' }),
      icon: TriangleAlert,
      tone: 'danger',
    });
  }
  if (summary) {
    // The invoice list has no duplicate filter, so this card cannot link to one.
    items.push({
      key: 'duplicates',
      label: 'Possible duplicates',
      count: summary.duplicates,
      caption: 'Open each invoice to decide',
      href: null,
      icon: Copy,
      tone: 'warning',
    });
    if (summary.reconciliationExceptions !== null) {
      items.push({
        key: 'reconciliation',
        label: 'Reconciliation exceptions',
        count: summary.reconciliationExceptions,
        caption: 'Outgoing bank rows not fully matched',
        // Reconciliation is organised by statement, not by a filter this count could use.
        href: '/reconciliation',
        icon: ArrowLeftRight,
        tone: 'warning',
      });
    }
  }
  return items;
}
