import { useRef, useState } from 'react';
import type { InvoiceSummary } from '@/types/invoices';
import { checkAllocations, type AllocationDraft, type OverpaymentChoice } from './allocation-math';
import { useApprovedInvoices, useSettlements } from './api';

const NO_OVERPAYMENT: OverpaymentChoice = { allow: false, reason: '' };

const isOpen = (invoice: InvoiceSummary) =>
  invoice.processingStatus === 'SUCCEEDED' &&
  invoice.paymentStatus !== 'PAID' &&
  invoice.paymentStatus !== 'VOID';

/** Rows, choices and live checks shared by the create and allocate forms. */
export function useAllocationForm({
  vendorId,
  currency,
  available,
  initialRows = [],
  preselected,
}: {
  vendorId: string;
  currency: string;
  /** In hundredths; null until a valid amount is known. */
  available: bigint | null;
  initialRows?: AllocationDraft[];
  /** An invoice to offer even if it is beyond the first page or not yet linked. */
  preselected?: InvoiceSummary;
}) {
  const [rows, setRows] = useState<AllocationDraft[]>(initialRows);
  const [overpayment, setOverpayment] = useState(NO_OVERPAYMENT);
  const nextKey = useRef(initialRows.length);
  const approved = useApprovedInvoices(vendorId);
  const settlements = useSettlements(
    [...new Set(rows.map((row) => row.invoiceId))].filter(Boolean),
  );

  const found = approved.data?.data ?? [];
  const extra = preselected && !found.some((i) => i.id === preselected.id) ? [preselected] : [];
  const candidates = [...extra, ...found].filter(
    (invoice) => invoice.currency === currency && isOpen(invoice),
  );
  const outstanding = new Map(
    [...settlements.byInvoice].map(([id, settlement]) => [id, settlement.outstanding]),
  );
  const check = checkAllocations(available, rows, outstanding, overpayment);

  return {
    rows,
    available,
    overpayment,
    check,
    candidates,
    outstanding,
    loadError: approved.error ?? settlements.error,
    truncated: (approved.data?.meta.total ?? 0) > found.length,
    setOverpayment,
    addRow: () =>
      setRows((current) => [...current, { key: nextKey.current++, invoiceId: '', amount: '' }]),
    changeRow: (key: number, change: Partial<AllocationDraft>) =>
      setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row))),
    removeRow: (key: number) => setRows((current) => current.filter((row) => row.key !== key)),
    clear: () => {
      setRows([]);
      setOverpayment(NO_OVERPAYMENT);
    },
  };
}

export type AllocationForm = ReturnType<typeof useAllocationForm>;
