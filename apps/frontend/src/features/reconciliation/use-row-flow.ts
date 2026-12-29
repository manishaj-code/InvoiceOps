// Moving between a statement's rows: j and k, and on to the next open row once
// the current one is decided.
import { useEffect, useRef } from 'react';
import { isTypingTarget } from '@/layouts/shortcuts';
import type { BankTransaction } from '@/types/reconciliation';

const needsDecision = (txn: BankTransaction) =>
  !txn.creditForReview && txn.reconState !== 'MATCHED';

/** The next row after `id` that still needs a person, wrapping to the top. */
export function nextOpenRow(
  transactions: BankTransaction[],
  id: string,
): BankTransaction | undefined {
  const at = transactions.findIndex((txn) => txn.id === id);
  if (at < 0) return undefined;
  return [...transactions.slice(at + 1), ...transactions.slice(0, at)].find(needsDecision);
}

const rowElement = (id: string) =>
  document.querySelector<HTMLTableRowElement>(`tr[data-txn="${id}"]`);

/** A dialog other than the sheet that shows the open row owns the keyboard. */
const dialogInTheWay = () =>
  [...document.querySelectorAll('[role="dialog"]')].some(
    (dialog) => !dialog.hasAttribute('data-row-sheet'),
  );

export function useRowFlow({
  transactions,
  selectedId,
  onSelect,
  split,
}: {
  transactions: BankTransaction[];
  selectedId: string;
  onSelect: (id: string) => void;
  split: boolean;
}) {
  // A decision settles later, when the props it started with may be out of date.
  const latest = useRef({ selectedId, onSelect });
  useEffect(() => {
    latest.current = { selectedId, onSelect };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const step = event.key === 'j' ? 1 : event.key === 'k' ? -1 : 0;
      if (!step || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (isTypingTarget(event.target) || dialogInTheWay()) return;
      const focused = document.activeElement?.closest('tr[data-txn]')?.getAttribute('data-txn');
      const from = latest.current.selectedId || focused || '';
      const at = transactions.findIndex((txn) => txn.id === from);
      const next = transactions[at < 0 ? 0 : at + step];
      if (!next) return;
      event.preventDefault();
      // Where a row opens over the list, a key only moves focus until one is open.
      if (split || latest.current.selectedId) latest.current.onSelect(next.id);
      rowElement(next.id)?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [transactions, split]);

  /** Call when a decision on `id` has been saved. */
  return (id: string) => {
    const next = nextOpenRow(transactions, id);
    // The person may have opened another row while the request was in flight.
    if (!next || latest.current.selectedId !== id) return;
    latest.current.onSelect(next.id);
    if (split) rowElement(next.id)?.focus();
  };
}
