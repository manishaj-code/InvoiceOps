/** Says, under the header's actions, why approve or reject is unavailable (docs/17). */
import { useProfile } from '@/features/auth/auth-context';
import type { InvoiceDetail } from '@/types/invoices';
import { approvalBlockers, blockerMessages } from './blockers';

export function DecisionNotice({ invoice, decide }: { invoice: InvoiceDetail; decide: boolean }) {
  const profile = useProfile();
  if (!decide) return null;
  const messages = blockerMessages(approvalBlockers(invoice, profile));
  if (messages.length === 0) return null;
  return (
    <div className="max-w-md text-right text-xs text-muted-foreground">
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
}
