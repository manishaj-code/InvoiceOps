import { useState } from 'react';
import { Callout } from '@/components/app/Callout';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import type { BankTransaction } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { isDuplicateWarning, useDeleteTransaction, useUpdateTransaction } from './api';
import { useManualForm, valuesOf } from './manual-form';
import { ManualTransactionFields } from './ManualTransactionFields';

/** Mounted only while open, so it always starts from the row as it is now. */
function EditRowForm({ txn, onClose }: { txn: BankTransaction; onClose: () => void }) {
  const update = useUpdateTransaction(txn.id);
  const form = useManualForm(valuesOf(txn), false);
  const [duplicateFor, setDuplicateFor] = useState<string | null>(null);
  const entry = JSON.stringify(form.values);

  const save = (allowDuplicate = false) => {
    if (!form.attempt()) return;
    update.mutate(form.toBody(allowDuplicate), {
      onSuccess: onClose,
      onError: (error) => setDuplicateFor(isDuplicateWarning(error) ? entry : null),
    });
  };

  return (
    <form
      aria-label="Edit this row"
      noValidate
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <ManualTransactionFields form={form} idPrefix={`edit-${txn.id}`} />
      <p className="text-xs text-muted-foreground">
        Saving removes the open suggestions for this row. Run matching again afterwards.
      </p>
      {duplicateFor === entry && (
        <Callout tone="warning" title="This looks like a row that is already recorded.">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={update.isPending}
            onClick={() => save(true)}
          >
            Save as a separate transaction
          </Button>
        </Callout>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save changes'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Correct or remove a row that was typed in by hand and holds no confirmed match. */
export function ManualRowActions({ txn, locale }: { txn: BankTransaction; locale: string }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = useDeleteTransaction(txn.id);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          Edit row
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDeleting(true)}>
          Delete row
        </Button>
      </div>
      {editing && <EditRowForm txn={txn} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={deleting}
        title="Delete this transaction?"
        description={
          <>
            This removes the {formatDate(txn.txnDate, locale)} row of{' '}
            {formatMoney(txn.signedAmount, txn.currency, locale)} and its suggestions. Payments are
            not changed. The deletion is recorded in the audit log.
          </>
        }
        confirmLabel="Delete transaction"
        pending={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSettled: () => setDeleting(false) })}
        onClose={() => setDeleting(false)}
      />
    </div>
  );
}
