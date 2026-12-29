import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { TextField } from '@/components/TextField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import type { Vendor, VendorInput } from '@/types/vendors';
import { useSaveVendor } from './api';
import { vendorSchema } from './schemas';

const FIELDS: readonly (readonly [keyof VendorInput, string])[] = [
  ['name', 'Name'],
  ['address', 'Address'],
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['gstin', 'GSTIN'],
  ['taxRegNo', 'Tax registration number'],
  ['currency', 'Currency'],
];

const toInput = (vendor?: Vendor) =>
  Object.fromEntries(FIELDS.map(([key]) => [key, vendor?.[key] ?? ''])) as unknown as VendorInput;

/** Fields long enough to take the whole width. */
const WIDE: readonly (keyof VendorInput)[] = ['name', 'address'];

function VendorForm({
  vendor,
  onSaved,
  onCancel,
}: {
  vendor?: Vendor;
  onSaved: (saved: Vendor) => void;
  onCancel: () => void;
}) {
  const save = useSaveVendor(vendor?.id);
  const form = useForm<VendorInput>({
    resolver: zodResolver(vendorSchema),
    defaultValues: toInput(vendor),
  });
  const submit = form.handleSubmit((values) =>
    save.mutate(values, {
      onSuccess: (saved) => {
        toast.success(vendor ? 'Vendor updated' : 'Vendor added');
        onSaved(saved);
      },
    }),
  );

  return (
    <Form {...form}>
      <form className="space-y-3" noValidate onSubmit={(event) => void submit(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([name, label]) => (
            <div key={name} className={WIDE.includes(name) ? 'sm:col-span-2' : undefined}>
              <TextField control={form.control} name={name} label={label} />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {vendor ? 'Save changes' : 'Add vendor'}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

/** Creates a vendor, or edits the one given. */
export function VendorFormDialog({
  open,
  vendor,
  onClose,
  onSaved,
}: {
  open: boolean;
  vendor?: Vendor;
  onClose: () => void;
  onSaved?: (saved: Vendor) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle>{vendor ? 'Edit vendor' : 'Add vendor'}</DialogTitle>
        <DialogDescription>Only the name is required.</DialogDescription>
        <VendorForm
          vendor={vendor}
          onCancel={onClose}
          onSaved={(saved) => {
            onClose();
            onSaved?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
