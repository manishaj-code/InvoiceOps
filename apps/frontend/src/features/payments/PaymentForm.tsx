import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormCard } from '@/components/app/FormCard';
import { FormField } from '@/components/app/FormField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { VendorPicker, type VendorChoice } from '@/features/vendors/VendorPicker';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import { PAYMENT_METHOD_VALUES, type PaymentMethod } from '@/types/enums';
import type { InvoiceSummary } from '@/types/invoices';
import type { CreatePaymentRequest } from '@/types/payments';
import { enumLabel } from '@/utils/format';
import { fromCents, parseCents } from '@/utils/money';
import { AllocationEditor } from './AllocationEditor';
import { AllocationSummary } from './AllocationSummary';
import { toAllocationRequest, type AllocationDraft } from './allocation-math';
import { useCreatePayment } from './api';
import { useAllocationForm } from './use-allocation-form';

export interface PaymentDefaults {
  vendor: VendorChoice | null;
  currency: string;
  amount: string;
  rows: AllocationDraft[];
  invoice?: InvoiceSummary;
}

const headerSchema = z.object({
  vendorId: z.string().min(1, 'Choose a vendor'),
  paymentDate: z.iso.date('Enter the payment date'),
  amount: z
    .string()
    .refine((value) => (parseCents(value) ?? 0n) > 0n, 'Enter an amount above zero'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter code such as USD'),
});

/** Today where the user is, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat('en-CA').format(new Date());

const TEXT_FIELDS = [
  ['reference', 'Payment reference', 100, 'For example a UTR or cheque number'],
  ['bankTxnRef', 'Bank transaction reference', 100, 'Optional statement line ID'],
  ['notes', 'Notes', 1000, 'Optional internal note'],
] as const;

export function PaymentForm({ defaults, locale }: { defaults: PaymentDefaults; locale: string }) {
  const navigate = useNavigate();
  const create = useCreatePayment();
  const idempotency = useIdempotencyKey();
  const [vendor, setVendor] = useState(defaults.vendor);
  const [values, setValues] = useState({
    paymentDate: today(),
    amount: defaults.amount,
    currency: defaults.currency,
    method: 'BANK_TRANSFER' as PaymentMethod,
    reference: '',
    bankTxnRef: '',
    notes: '',
  });
  const [submitted, setSubmitted] = useState(false);
  const allocation = useAllocationForm({
    vendorId: vendor?.id ?? '',
    currency: values.currency,
    available: parseCents(values.amount),
    initialRows: defaults.rows,
    preselected: defaults.invoice,
  });

  const header = headerSchema.safeParse({
    ...values,
    vendorId: vendor?.id ?? '',
  });
  const errorFor = (field: string) =>
    submitted ? header.error?.issues.find((issue) => issue.path[0] === field)?.message : undefined;
  const set = (change: Partial<typeof values>) => setValues((now) => ({ ...now, ...change }));

  const submit = () => {
    setSubmitted(true);
    if (!vendor || !header.success || allocation.check.blocker) return;
    const body: CreatePaymentRequest = {
      vendorId: vendor.id,
      paymentDate: values.paymentDate,
      amount: fromCents(parseCents(values.amount)!),
      currency: values.currency,
      method: values.method,
      ...Object.fromEntries(
        TEXT_FIELDS.flatMap(([key]) => (values[key].trim() ? [[key, values[key].trim()]] : [])),
      ),
      ...(allocation.rows.length > 0 &&
        toAllocationRequest(allocation.rows, allocation.check, allocation.overpayment)),
    };
    create.mutate(
      { body, key: idempotency.keyFor(body) },
      {
        onSuccess: (payment) => {
          toast.success(`${payment.paymentNumber} recorded`);
          void navigate(`/payments/${payment.id}`);
        },
      },
    );
  };

  const problem = (field: string, id: string) =>
    errorFor(field) && (
      <p id={id} role="alert" className="mt-1.5 text-xs text-destructive">
        {errorFor(field)}
      </p>
    );
  return (
    <form
      noValidate
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="space-y-5">
        <FormCard title="Payment">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <VendorPicker
                label="Vendor"
                value={vendor}
                onChange={(next) => {
                  setVendor(next);
                  // Another vendor's invoices cannot stay listed.
                  allocation.clear();
                  if (next?.currency) set({ currency: next.currency });
                }}
              />
              {problem('vendorId', 'vendor-error')}
            </div>
            <FormField id="payment-date" label="Payment date" error={errorFor('paymentDate')}>
              <Input
                id="payment-date"
                type="date"
                className="tabular-nums"
                value={values.paymentDate}
                onChange={(event) => set({ paymentDate: event.target.value })}
              />
            </FormField>
            <FormField id="payment-method" label="Method">
              <NativeSelect
                id="payment-method"
                value={values.method}
                onChange={(event) => set({ method: event.target.value as PaymentMethod })}
              >
                {PAYMENT_METHOD_VALUES.map((method) => (
                  <option key={method} value={method}>
                    {enumLabel(method)}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField id="payment-amount" label="Amount" error={errorFor('amount')}>
              <Input
                id="payment-amount"
                inputMode="decimal"
                placeholder="0.00"
                className="text-right tabular-nums"
                value={values.amount}
                onChange={(event) => set({ amount: event.target.value })}
              />
            </FormField>
            <FormField
              id="payment-currency"
              label="Currency"
              hint="Three-letter code, for example USD"
              error={errorFor('currency')}
            >
              <Input
                id="payment-currency"
                maxLength={3}
                className="uppercase"
                value={values.currency}
                onChange={(event) => set({ currency: event.target.value.toUpperCase() })}
              />
            </FormField>
          </div>
        </FormCard>
        <FormCard title="References">
          <div className="grid gap-4 sm:grid-cols-2">
            {TEXT_FIELDS.map(([key, label, max, placeholder]) => (
              <FormField
                key={key}
                id={`payment-${key}`}
                label={label}
                className={key === 'notes' ? 'sm:col-span-2' : undefined}
              >
                <Input
                  id={`payment-${key}`}
                  maxLength={max}
                  placeholder={placeholder}
                  value={values[key]}
                  onChange={(event) => set({ [key]: event.target.value })}
                />
              </FormField>
            ))}
          </div>
        </FormCard>
        <FormCard
          title="Apply to invoices"
          description={
            vendor
              ? `Approved unpaid invoices for ${vendor.name}. Optional: leave empty to record the payment unallocated.`
              : 'Optional: leave empty to record the payment unallocated.'
          }
        >
          {vendor && /^[A-Z]{3}$/.test(values.currency) ? (
            <AllocationEditor form={allocation} currency={values.currency} locale={locale} />
          ) : (
            <p className="rounded-lg border border-dashed bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">
              Choose a vendor and currency first.
            </p>
          )}
        </FormCard>
        {submitted && allocation.check.blocker && (
          <p role="alert" className="text-sm text-destructive">
            The allocations need attention.
          </p>
        )}
      </div>
      <div className="space-y-3 lg:sticky lg:top-20">
        <AllocationSummary
          available={allocation.available}
          check={allocation.check}
          currency={values.currency}
          locale={locale}
          actions={
            <>
              <Button type="submit" className="w-full" disabled={create.isPending}>
                {create.isPending ? 'Recording…' : 'Record payment'}
              </Button>
              <Button asChild variant="outline" className="w-full">
                <Link to="/payments">Cancel</Link>
              </Button>
            </>
          }
        />
      </div>
    </form>
  );
}
