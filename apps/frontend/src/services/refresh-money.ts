import type { QueryClient } from '@tanstack/react-query';

/**
 * A vendor or payment change shows up in balances, statuses and totals across
 * screens, so each of those is fetched again.
 */
export function refreshMoneyViews(queryClient: QueryClient) {
  return Promise.all(
    ['vendors', 'payments', 'invoices', 'reconciliation', 'dashboard'].map((root) =>
      queryClient.invalidateQueries({ queryKey: [root] }),
    ),
  );
}
