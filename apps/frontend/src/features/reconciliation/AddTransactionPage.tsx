import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Callout } from '@/components/app/Callout';
import { FormCard } from '@/components/app/FormCard';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/features/auth/auth-context';
import type { AddedTransaction } from '@/types/reconciliation';
import { formatDate, formatMoney } from '@/utils/format';
import { isDuplicateWarning, useAddTransaction, useRunMatching } from './api';
import { emptyManualValues, useManualForm } from './manual-form';
import { ManualTransactionFields } from './ManualTransactionFields';

type Intent = 'review' | 'another';

function AddedResult({
  added,
  locale,
  onAnother,
}: {
  added: AddedTransaction;
  locale: string;
  onAnother: () => void;
}) {
  const navigate = useNavigate();
  const run = useRunMatching(added.statementId);
  const { transaction: txn } = added;
  return (
    <section className="space-y-3">
      <Callout tone="success" title="Transaction added">
        {formatDate(txn.txnDate, locale)} · {formatMoney(txn.signedAmount, txn.currency, locale)}
        {txn.description && ` · ${txn.description}`}
      </Callout>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={run.isPending}
          onClick={() =>
            run.mutate(undefined, {
              onSuccess: () => void navigate(`/reconciliation/${added.statementId}`),
            })
          }
        >
          {run.isPending ? 'Matching…' : 'Find matches'}
        </Button>
        <Button variant="outline" onClick={onAnother}>
          Add another
        </Button>
        <Button asChild variant="outline">
          <Link to={`/reconciliation/${added.statementId}`}>View statement</Link>
        </Button>
      </div>
    </section>
  );
}

/** A bank row that is not in a file: typed in here, then matched like any other. */
export function AddTransactionPage() {
  const { organization } = useProfile();
  const [search] = useSearchParams();
  const add = useAddTransaction();
  const form = useManualForm(
    emptyManualValues(organization.baseCurrency, search.get('account') ?? ''),
    true,
  );
  const [added, setAdded] = useState<AddedTransaction | null>(null);
  const [intent, setIntent] = useState<Intent>('review');
  // The warning belongs to the values it was raised for.
  const [duplicateFor, setDuplicateFor] = useState<string | null>(null);
  const entry = JSON.stringify(form.values);

  const submit = (next: Intent, allowDuplicate = false) => {
    if (!form.attempt()) return;
    setIntent(next);
    add.mutate(
      { accountLabel: form.values.accountLabel.trim(), ...form.toBody(allowDuplicate) },
      {
        onSuccess: (result) => {
          setDuplicateFor(null);
          if (next === 'another') form.clearEntry();
          else setAdded(result);
        },
        onError: (error) => setDuplicateFor(isDuplicateWarning(error) ? entry : null),
      },
    );
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <PageHeader
        title="Add bank transaction"
        description="Type in a bank row instead of importing a file, then match it to a payment."
      />
      {added ? (
        <AddedResult
          added={added}
          locale={organization.locale}
          onAnother={() => {
            setAdded(null);
            form.clearEntry();
          }}
        />
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit('review');
          }}
        >
          <FormCard title="Transaction">
            <ManualTransactionFields form={form} idPrefix="manual" withAccount />
          </FormCard>
          {duplicateFor === entry && (
            <Callout tone="warning" title="This looks like a row that is already recorded.">
              <p>
                A transaction with the same date, amount and text exists for this account. Add it
                only if it is a separate transaction, such as two equal payments on one day.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-2"
                disabled={add.isPending}
                onClick={() => submit(intent, true)}
              >
                Add as a separate transaction
              </Button>
            </Callout>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={add.isPending}>
              {add.isPending && intent === 'review' ? 'Saving…' : 'Save transaction'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={add.isPending}
              onClick={() => submit('another')}
            >
              Save and add another
            </Button>
            <Button asChild variant="outline">
              <Link to="/reconciliation">Cancel</Link>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
