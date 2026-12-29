import { useRef } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { BankTransaction } from '@/types/reconciliation';
import { TransactionPanel } from './TransactionPanel';
import { TransactionTable } from './TransactionTable';
import { useFitHeight } from './use-fit-height';
import { useRowFlow } from './use-row-flow';

const PICK_A_ROW = 'Open a bank row to compare it with its payment and invoice, and decide.';

/**
 * The rows of a statement with the open row beside them on a wide screen, or in
 * a sheet over them on a narrower one.
 */
export function TransactionWorkspace({
  statementId,
  transactions,
  selectedId,
  onSelect,
  locale,
  manual,
}: {
  statementId: string;
  transactions: BankTransaction[];
  selectedId: string;
  onSelect: (id: string) => void;
  locale: string;
  manual: boolean;
}) {
  const split = useMediaQuery('(min-width: 80rem)');
  const selected = transactions.find((txn) => txn.id === selectedId);
  const closedId = useRef('');
  const [fitPanel, panelHeight] = useFitHeight();
  const decided = useRowFlow({ transactions, selectedId, onSelect, split });
  const panel = selected && (
    // Keyed, so a half-filled form never carries over to another row.
    <TransactionPanel
      key={selected.id}
      statementId={statementId}
      txn={selected}
      locale={locale}
      manual={manual}
      onDecided={() => decided(selected.id)}
    />
  );
  const list = (
    <TransactionTable
      transactions={transactions}
      selectedId={selectedId}
      onSelect={onSelect}
      locale={locale}
      openFollowsFocus={split}
    />
  );

  if (split) {
    return (
      <div className="grid grid-cols-[22rem_minmax(0,1fr)] items-start gap-4">
        {list}
        {/* Stays in view below the top bar while the list scrolls. */}
        <div
          ref={fitPanel}
          className="sticky top-[4.5rem] overflow-y-auto"
          style={{ maxHeight: panelHeight }}
        >
          {panel ?? (
            <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              {PICK_A_ROW}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {!selected && <p className="text-sm text-muted-foreground">{PICK_A_ROW}</p>}
      {list}
      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (open) return;
          closedId.current = selectedId;
          onSelect('');
        }}
      >
        <SheetContent
          data-row-sheet
          // Not the first field: that would open a phone keyboard and swallow j and k.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          className="w-full gap-0 overflow-y-auto sm:max-w-2xl"
          // No trigger element opened the sheet, so focus is returned to the list by hand.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.querySelector<HTMLElement>(`tr[data-txn="${closedId.current}"]`)?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>Bank row {selected?.rowNumber}</SheetTitle>
            <SheetDescription className="sr-only">{PICK_A_ROW}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">{panel}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}
