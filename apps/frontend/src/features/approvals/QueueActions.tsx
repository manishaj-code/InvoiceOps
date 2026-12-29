/** Approve and Reject on a queue row: the same request, version and rules as the invoice page. */
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/features/auth/auth-context';
import type { QueueRow } from '@/types/approvals';
import { useDecision, type DecisionKind } from './api';
import { approvalBlockers } from './blockers';
import { DECISION_COPY, DecisionDialog, decisionSubject } from './DecisionDialog';

type Quick = Exclude<DecisionKind, 'reopen'>;

export function QueueActions({ row }: { row: QueueRow }) {
  const profile = useProfile();
  const decision = useDecision(row.id, row.version);
  const [open, setOpen] = useState<Quick | null>(null);

  const blocked = approvalBlockers({ ...row, submittedById: row.submittedBy?.id ?? null }, profile);
  const label = row.invoiceNumber ?? row.fileName ?? 'invoice';

  return (
    <div className="flex justify-end gap-1.5">
      <Button
        size="sm"
        aria-label={`Approve ${label}`}
        disabled={blocked.approve !== null || decision.isPending}
        title={blocked.approve ?? undefined}
        onClick={() => setOpen('approve')}
      >
        <Check aria-hidden />
        Approve
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="border-danger-ink/40 text-danger-ink hover:bg-danger-soft"
        aria-label={`Reject ${label}`}
        disabled={blocked.reject !== null || decision.isPending}
        title={blocked.reject ?? undefined}
        onClick={() => setOpen('reject')}
      >
        <X aria-hidden />
        Reject
      </Button>
      {open && (
        <DecisionDialog
          kind={open}
          subject={decisionSubject(row, profile.organization.locale)}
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
    </div>
  );
}
