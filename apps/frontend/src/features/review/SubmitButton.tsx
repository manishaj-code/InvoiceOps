import { Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/features/auth/auth-context';
import type { InvoiceDetail } from '@/types/invoices';
import { useSubmitForApproval } from './api';
import { submitBlocker } from './SubmitNotice';

/** The reason it is disabled appears in `SubmitNotice` above the tabs and as the tooltip. */
export function SubmitButton({ invoice }: { invoice: InvoiceDetail }) {
  const maySubmit = usePermission('invoice.submit');
  const submit = useSubmitForApproval(invoice.id);
  const open =
    invoice.processingStatus === 'SUCCEEDED' &&
    invoice.reviewStatus === 'NEEDS_REVIEW' &&
    invoice.approvalStatus !== 'APPROVED';
  if (!maySubmit || !open) return null;

  const blocker = submitBlocker(invoice);
  return (
    <Button
      disabled={blocker !== null || submit.isPending}
      title={blocker ?? undefined}
      onClick={() =>
        submit.mutate(undefined, { onSuccess: () => toast.success('Submitted for approval') })
      }
    >
      <Send aria-hidden />
      Submit for approval
    </Button>
  );
}
