/** Shows the invoice's vendor and lets a person confirm which one it is. */
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePermission } from '@/features/auth/auth-context';
import { useExtraction } from '@/features/extraction/api';
import type { InvoiceDetail } from '@/types/invoices';
import { useCreateVendorFromInvoice, useLinkVendor, useVendorSuggestions } from './api';
import { VendorPicker, type VendorChoice } from './VendorPicker';

function LinkForm({ invoice, onDone }: { invoice: InvoiceDetail; onDone: () => void }) {
  const extraction = useExtraction(invoice.id, invoice.processingStatus);
  const read = (fieldKey: string) =>
    extraction.data?.fields.find((field) => field.fieldKey === fieldKey)?.currentValue ?? '';
  const name = read('vendor.name') || (invoice.vendor?.name ?? '');
  const suggestions = useVendorSuggestions(name, read('vendor.gstin'));
  const link = useLinkVendor(invoice.id);
  const create = useCreateVendorFromInvoice(invoice.id);
  const [chosen, setChosen] = useState<VendorChoice | null>(null);
  const done = ({ checksRefreshed }: { checksRefreshed: boolean }, message: string) => {
    if (checksRefreshed) toast.success(message);
    else toast.warning('Linked, but the checks could not run. Use Revalidate.');
    onDone();
  };

  const offered = [
    ...(suggestions.data?.exact ? [[suggestions.data.exact, 'Exact match'] as const] : []),
    ...(suggestions.data?.similar ?? []).map((vendor) => [vendor, 'Similar name'] as const),
  ].filter(([vendor]) => vendor.id !== invoice.vendor?.id);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return;
        link.mutate(chosen.id, { onSuccess: (result) => done(result, 'Vendor linked') });
      }}
    >
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Suggestions</legend>
        {offered.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {suggestions.isLoading
              ? 'Looking…'
              : invoice.vendor
                ? 'No other vendor matches.'
                : 'No matching vendor found.'}
          </p>
        ) : (
          offered.map(([vendor, kind]) => (
            <label key={vendor.id} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="suggestion"
                className="size-4 accent-primary"
                checked={chosen?.id === vendor.id}
                onChange={() => setChosen(vendor)}
              />
              {vendor.name}
              <span className="text-muted-foreground">({kind})</span>
            </label>
          ))
        )}
      </fieldset>
      <VendorPicker label="Vendor" state="ACTIVE" value={chosen} onChange={setChosen} />
      <DialogFooter>
        {name && (
          <Button
            type="button"
            variant="outline"
            disabled={create.isPending || link.isPending}
            onClick={() =>
              create.mutate(undefined, {
                onSuccess: (result) => done(result, `Vendor "${name}" created and linked`),
              })
            }
          >
            Create “{name}” as new vendor
          </Button>
        )}
        <Button
          type="submit"
          disabled={!chosen || chosen.id === invoice.vendor?.id || link.isPending}
        >
          Link vendor
        </Button>
      </DialogFooter>
    </form>
  );
}

export function VendorLinkControl({ invoice }: { invoice: InvoiceDetail }) {
  const mayLink = usePermission('vendor.write');
  const [open, setOpen] = useState(false);
  // The API links only processed invoices that are not yet approved.
  const linkable =
    mayLink && invoice.processingStatus === 'SUCCEEDED' && invoice.approvalStatus !== 'APPROVED';
  if (!invoice.vendor && !linkable) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Vendor</span>
      {invoice.vendor ? (
        <Link to={`/vendors/${invoice.vendor.id}`} className="text-primary hover:underline">
          {invoice.vendor.name}
        </Link>
      ) : (
        <span>Not linked</span>
      )}
      {linkable && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          {invoice.vendor ? 'Change vendor' : 'Link vendor'}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Link vendor</DialogTitle>
          <DialogDescription>
            Suggestions come from the name and GSTIN on the invoice. Nothing is linked until you
            confirm.
          </DialogDescription>
          <LinkForm invoice={invoice} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
