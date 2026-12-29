/** Administrator credit note or write-off against one invoice (docs/15). */
import { useState } from 'react';
import { toast } from 'sonner';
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
import { fromCents, parseCents } from '@/utils/money';
import { useAdjustInvoice } from './api';

function AdjustmentForm({ invoiceId, onDone }: { invoiceId: string; onDone: () => void }) {
  const adjust = useAdjustInvoice(invoiceId);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const cents = parseCents(amount, { signed: true });
  const valid = cents !== null && cents !== 0n && reason.trim() !== '';

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        adjust.mutate(
          { amount: fromCents(cents), reason: reason.trim() },
          {
            onSuccess: () => {
              toast.success('Adjustment recorded');
              onDone();
            },
          },
        );
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="adjustment-amount">Amount</Label>
        <Input
          id="adjustment-amount"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          A positive amount reduces what is owed; a negative one increases it.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="adjustment-reason">Reason</Label>
        <Input
          id="adjustment-reason"
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={!valid || adjust.isPending}>
          Record adjustment
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AdjustmentDialog({ invoiceId }: { invoiceId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Add adjustment
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Add adjustment</DialogTitle>
          <DialogDescription>
            A credit note or write-off. It is kept in the audit history and cannot be deleted.
          </DialogDescription>
          <AdjustmentForm invoiceId={invoiceId} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
