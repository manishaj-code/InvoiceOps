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
import type { Vendor } from '@/types/vendors';
import { useMergeVendor } from './api';
import { VendorPicker, type VendorChoice } from './VendorPicker';

function MergeForm({ vendor, onMerged }: { vendor: Vendor; onMerged: (intoId: string) => void }) {
  const merge = useMergeVendor(vendor.id);
  const [into, setInto] = useState<VendorChoice | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!into || !confirmed) return;
        merge.mutate(into.id, {
          onSuccess: (result) => {
            toast.success(
              `Merged: ${result.movedInvoices} invoices and ${result.movedPayments} payments moved`,
            );
            if (!result.checksRefreshed) {
              toast.warning('Some invoices could not be re-checked. Use Revalidate on them.');
            }
            onMerged(result.intoId);
          },
        });
      }}
    >
      <VendorPicker
        label="Vendor to keep"
        value={into}
        onChange={(next) => {
          setInto(next);
          setConfirmed(false);
        }}
        excludeId={vendor.id}
      />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-primary"
          checked={confirmed}
          disabled={!into}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        <span>
          Move all invoices and payments of {vendor.name} to {into?.name ?? 'the chosen vendor'}.
          This cannot be undone.
        </span>
      </label>
      <DialogFooter>
        <Button
          type="submit"
          variant="destructive"
          disabled={!into || !confirmed || merge.isPending}
        >
          Merge vendors
        </Button>
      </DialogFooter>
    </form>
  );
}

export function MergeVendorDialog({
  vendor,
  open,
  onClose,
  onMerged,
}: {
  vendor: Vendor;
  open: boolean;
  onClose: () => void;
  onMerged: (intoId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogTitle>Merge vendor</DialogTitle>
        <DialogDescription>
          {vendor.name} is marked as merged and can no longer be used.
        </DialogDescription>
        <MergeForm
          vendor={vendor}
          onMerged={(intoId) => {
            onClose();
            onMerged(intoId);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
