import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function Body({
  confirmLabel,
  pending,
  reasonRequired,
  reasonOptional,
  reasonLabel,
  reasonHint,
  onConfirm,
  onCancel,
}: {
  confirmLabel: string;
  pending: boolean;
  reasonRequired: boolean;
  reasonOptional: boolean;
  reasonLabel: string;
  reasonHint?: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(reason.trim());
      }}
    >
      {(reasonRequired || reasonOptional) && (
        <div className="space-y-1">
          <Label htmlFor="confirm-reason">{reasonLabel}</Label>
          <Input
            id="confirm-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {reasonHint && <p className="text-xs text-muted-foreground">{reasonHint}</p>}
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || (reasonRequired && !reason.trim())}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A second, explicit step for actions that change or undo records. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending = false,
  reasonRequired = false,
  reasonOptional = false,
  reasonLabel = 'Reason',
  reasonHint,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pending?: boolean;
  /** The reason is stored in the audit history. */
  reasonRequired?: boolean;
  reasonOptional?: boolean;
  reasonLabel?: string;
  /** Shown under the reason field, e.g. why it is required. */
  reasonHint?: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <Body
          confirmLabel={confirmLabel}
          pending={pending}
          reasonRequired={reasonRequired}
          reasonOptional={reasonOptional}
          reasonLabel={reasonLabel}
          reasonHint={reasonHint}
          onConfirm={onConfirm}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
