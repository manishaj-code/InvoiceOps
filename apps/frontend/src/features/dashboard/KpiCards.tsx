import { CircleCheck, CircleDollarSign, FileText, Hourglass, Wallet } from 'lucide-react';
import { StatCard } from '@/components/app/StatCard';
import type { CurrencyAmount, DashboardFilterValues, DashboardSummary } from '@/types/dashboard';
import { formatAmounts } from '@/utils/format';
import { invoicesHref } from './links';

export function KpiCards({
  summary,
  filters,
  locale,
}: {
  summary: DashboardSummary;
  filters: DashboardFilterValues;
  locale: string;
}) {
  // One line per currency; currencies are never added together.
  const money = (amounts: CurrencyAmount[]) =>
    amounts.length > 0 ? formatAmounts(amounts, locale) : ['—'];
  const all = invoicesHref(filters) ?? undefined;

  return (
    <ul
      className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      aria-label="Key figures"
    >
      <li>
        <StatCard
          label="Total invoices"
          value={String(summary.totalInvoices)}
          icon={FileText}
          href={all}
        />
      </li>
      <li>
        <StatCard
          label="Total amount"
          value={money(summary.totalAmounts)}
          caption="Per currency"
          icon={Wallet}
          href={all}
        />
      </li>
      <li>
        <StatCard
          label="Approved"
          value={String(summary.approved)}
          icon={CircleCheck}
          tone="success"
          href={invoicesHref(filters, { approvalStatus: 'APPROVED' }) ?? undefined}
        />
      </li>
      {/* Paid and Unpaid each cover two payment statuses, which the list cannot filter
          on at once, so these cards do not link. */}
      {summary.payments && (
        <>
          <li>
            <StatCard
              label="Paid"
              value={money(summary.payments.paid.amounts)}
              caption={`${summary.payments.paid.count} approved invoices paid in full`}
              icon={CircleDollarSign}
              tone="success"
            />
          </li>
          <li>
            <StatCard
              label="Unpaid"
              value={money(summary.payments.unpaid.amounts)}
              caption={`Outstanding on ${summary.payments.unpaid.count} approved invoices`}
              icon={Hourglass}
              tone="warning"
            />
          </li>
        </>
      )}
    </ul>
  );
}
