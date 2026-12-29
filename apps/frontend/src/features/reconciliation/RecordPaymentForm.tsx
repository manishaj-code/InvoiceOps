import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AllocationEditor } from '@/features/payments/AllocationEditor';
import { toAllocationRequest } from '@/features/payments/allocation-math';
import { useAllocationForm } from '@/features/payments/use-allocation-form';
import { VendorPicker, type VendorChoice } from '@/features/vendors/VendorPicker';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import type { BankTransaction } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { parseCents } from '@/utils/money';
import { reported, useRecordPayment } from './api';

/** A payment that exists on the bank statement but was never recorded. */
export function RecordPaymentForm({
  txn,
  locale,
  onDecided,
}: {
  txn: BankTransaction;
  locale: string;
  onDecided?: () => void;
}) {
  const record = useRecordPayment(txn.id);
  const idempotency = useIdempotencyKey();
  const [vendor, setVendor] = useState<VendorChoice | null>(null);
  const [reference, setReference] = useState(txn.reference ?? '');
  const [notes, setNotes] = useState('');
  const allocation = useAllocationForm({
    vendorId: vendor?.id ?? '',
    currency: txn.currency,
    available: parseCents(txn.unmatchedAmount),
  });

  const submit = () => {
    if (!vendor || allocation.check.blocker) return;
    const body = {
      vendorId: vendor.id,
      ...(reference.trim() && { reference: reference.trim() }),
      ...(notes.trim() && { notes: notes.trim() }),
      ...(allocation.rows.length > 0 &&
        toAllocationRequest(allocation.rows, allocation.check, allocation.overpayment)),
    };
    void record.mutateAsync({ body, key: idempotency.keyFor(body) }).then(() => {
      idempotency.reset();
      onDecided?.();
    }, reported);
  };

  return (
    <form
      aria-label="Record payment from this row"
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className="text-sm">
        A payment of {formatMoney(txn.unmatchedAmount, txn.currency, locale)} dated{' '}
        {formatDate(txn.txnDate, locale)} will be recorded and matched to this row.
      </p>
      <VendorPicker
        label="Vendor"
        value={vendor}
        onChange={(next) => {
          setVendor(next);
          allocation.clear();
        }}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`record-reference-${txn.id}`}>Reference</Label>
          <Input
            id={`record-reference-${txn.id}`}
            maxLength={100}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`record-notes-${txn.id}`}>Note (optional)</Label>
          <Input
            id={`record-notes-${txn.id}`}
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>
      {vendor && <AllocationEditor form={allocation} currency={txn.currency} locale={locale} />}
      <Button
        type="submit"
        size="sm"
        disabled={!vendor || Boolean(allocation.check.blocker) || record.isPending}
      >
        Create payment and match
      </Button>
    </form>
  );
}
