import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { formatMoney } from '@/utils/format';
import { fromCents } from '@/utils/money';
import { availableFor, suggestedAmount } from './allocation-math';
import { CANDIDATE_LIMIT } from './api';
import type { AllocationForm } from './use-allocation-form';

export function AllocationEditor({
  form,
  currency,
  locale,
}: {
  form: AllocationForm;
  currency: string;
  locale: string;
}) {
  const { rows, check, candidates, outstanding, overpayment } = form;
  const money = (amount: string) => formatMoney(amount, currency, locale);

  return (
    <div className="space-y-3">
      {form.loadError && (
        <p role="alert" className="text-sm text-destructive">
          {form.loadError.message}
        </p>
      )}
      {rows.map((row, index) => {
        const owed = outstanding.get(row.invoiceId);
        const name = `allocation ${index + 1}`;
        return (
          <div key={row.key} className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
            <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_2.25rem]">
              <NativeSelect
                aria-label={`Invoice for ${name}`}
                value={row.invoiceId}
                onChange={(event) => form.changeRow(row.key, { invoiceId: event.target.value })}
              >
                <option value="">Choose an invoice</option>
                {candidates.map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.invoiceNumber ?? invoice.fileName ?? 'Invoice'}
                    {invoice.totalAmount && ` · ${money(invoice.totalAmount)}`}
                  </option>
                ))}
              </NativeSelect>
              <Input
                inputMode="decimal"
                aria-label={`Amount for ${name}`}
                placeholder="0.00"
                className="text-right tabular-nums"
                value={row.amount}
                onChange={(event) => form.changeRow(row.key, { amount: event.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${name}`}
                onClick={() => form.removeRow(row.key)}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            {owed && (
              <p className="text-xs text-muted-foreground tabular-nums">
                Outstanding {money(owed)}
                {' · '}
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() =>
                    form.changeRow(row.key, {
                      amount: suggestedAmount(owed, availableFor(form.available, rows, row.key)),
                    })
                  }
                >
                  Fill in
                </button>
              </p>
            )}
            {check.rowErrors[index] && (
              <p className="text-xs text-destructive">{check.rowErrors[index]}</p>
            )}
          </div>        );
      })}
      <Button type="button" variant="outline" size="sm" onClick={form.addRow}>
        <Plus aria-hidden />
        Add invoice
      </Button>
      {candidates.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No approved, unpaid {currency} invoices for this vendor.
        </p>
      )}
      {form.truncated && (
        <p className="text-xs text-muted-foreground">
          Only the {CANDIDATE_LIMIT} invoices due soonest are listed.
        </p>
      )}
      {rows.length > 0 && (
        <p role="status" className="text-sm tabular-nums">
          Allocating {money(fromCents(check.allocated))}
          {check.remaining !== null && ` · ${money(fromCents(check.remaining))} left unallocated`}
        </p>
      )}
      {check.overpays && (
        <div className="space-y-3 rounded-lg border border-warning bg-warning/10 p-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={overpayment.allow}
              onChange={(event) =>
                form.setOverpayment({
                  ...overpayment,
                  allow: event.target.checked,
                })
              }
            />
            Record the excess as an overpayment credit
          </label>
          <div className="space-y-1">
            <Label htmlFor="overpayment-reason">Reason for the overpayment</Label>
            <Input
              id="overpayment-reason"
              maxLength={500}
              value={overpayment.reason}
              onChange={(event) =>
                form.setOverpayment({
                  ...overpayment,
                  reason: event.target.value,
                })
              }
            />
          </div>
        </div>
      )}
      {rows.length > 0 && check.blocker && (
        <p role="alert" className="text-sm text-destructive">
          {check.blocker}
        </p>
      )}
    </div>
  );
}

