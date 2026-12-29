/** Approve, reject and reopen on the invoice page (docs/17). */
import { Check, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePermission, useProfile } from '@/features/auth/auth-context';
import type { InvoiceDetail } from '@/types/invoices';
import { useDecision, type DecisionKind } from './api';
import { approvalBlockers } from './blockers';
import { DECISION_COPY, DecisionDialog, decisionSubject } from './DecisionDialog';

/**
 * `decide` is true when the header's primary action is the decision (see `primaryAction`);
 * the reasons a button is disabled appear in `DecisionNotice` and as its tooltip.
 */
export function DecisionActions({ invoice, decide }: { invoice: InvoiceDetail; decide: boolean }) {
  const profile = useProfile();
  const mayReopen = usePermission('invoice.reopen');
  const decision = useDecision(invoice.id, invoice.version);
  const [open, setOpen] = useState<DecisionKind | null>(null);

  const reopenable = mayReopen && invoice.approvalStatus === 'APPROVED';
  if (!decide && !reopenable) return null;

  const blocked = decide ? approvalBlockers(invoice, profile) : null;

  return (
    <>
      {blocked && (
        <>
          <Button
            disabled={blocked.approve !== null || decision.isPending}
            title={blocked.approve ?? undefined}
            onClick={() => setOpen('approve')}
          >
            <Check aria-hidden />
            Approve
          </Button>
          <Button
            variant="outline"
            className="border-danger-ink/40 text-danger-ink hover:bg-danger-soft"
            disabled={blocked.reject !== null || decision.isPending}
            title={blocked.reject ?? undefined}
            onClick={() => setOpen('reject')}
          >
            <X aria-hidden />
            Reject
          </Button>
        </>
      )}
      {reopenable && (
        <Button variant="outline" disabled={decision.isPending} onClick={() => setOpen('reopen')}>
          <RotateCcw aria-hidden />
          Reopen
        </Button>
      )}
      {open && (
        <DecisionDialog
          kind={open}
          subject={decisionSubject(invoice, profile.organization.locale)}
          pending={decision.isPending}
          onClose={() => setOpen(null)}
          onConfirm={(comment) =>
            decision.mutate(
              { kind: open, comment },
              {
                onSuccess: () => toast.success(DECISION_COPY[open].done),
                onSettled: () => setOpen(null),
              },
            )
          }
        />
      )}
    </>
  );
}
