/** Applies what is left of a recorded payment to more invoices. */
import { Button } from '@/components/ui/button';
import { useIdempotencyKey } from '@/hooks/use-idempotency-key';
import type { PaymentDetail } from '@/types/payments';
import { apiCents } from '@/utils/money';
import { AllocationEditor } from './AllocationEditor';
import { toAllocationRequest } from './allocation-math';
import { useAllocate } from './api';
import { useAllocationForm } from './use-allocation-form';

export function AllocateSection({
  payment,
  vendorId,
  locale,
}: {
  payment: PaymentDetail;
  vendorId: string;
  locale: string;
}) {
  const allocate = useAllocate(payment.id);
  const idempotency = useIdempotencyKey();
  const form = useAllocationForm({
    vendorId,
    currency: payment.currency,
    available: apiCents(payment.unallocatedAmount),
  });

  return (
    <form
      className="max-w-2xl space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.rows.length === 0 || form.check.blocker) return;
        const body = toAllocationRequest(form.rows, form.check, form.overpayment);
        allocate.mutate(
          { body, key: idempotency.keyFor(body) },
          {
            onSuccess: () => {
              idempotency.reset();
              form.clear();
            },
          },
        );
      }}
    >
      <AllocationEditor form={form} currency={payment.currency} locale={locale} />
      {form.rows.length > 0 && (
        <Button type="submit" disabled={allocate.isPending || form.check.blocker !== null}>
          Apply payment
        </Button>
      )}
    </form>
  );
}
