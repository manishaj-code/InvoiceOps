import { FormField } from '@/components/app/FormField';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { ManualForm } from './manual-form';

/** The fields of one hand-entered bank row; `idPrefix` keeps the ids of several forms apart. */
export function ManualTransactionFields({
  form,
  idPrefix,
  withAccount = false,
}: {
  form: ManualForm;
  idPrefix: string;
  withAccount?: boolean;
}) {
  const { values, set, errorFor } = form;
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {withAccount && (
        <FormField
          id={id('account')}
          label="Account name"
          hint="Rows of one account are kept together in one statement."
          error={errorFor('accountLabel')}
          className="sm:col-span-2"
        >
          <Input
            id={id('account')}
            maxLength={100}
            placeholder="For example HDFC Current account"
            value={values.accountLabel}
            onChange={(event) => set({ accountLabel: event.target.value })}
          />
        </FormField>
      )}
      <FormField id={id('date')} label="Transaction date" error={errorFor('txnDate')}>
        <Input
          id={id('date')}
          type="date"
          className="tabular-nums"
          value={values.txnDate}
          onChange={(event) => set({ txnDate: event.target.value })}
        />
      </FormField>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium leading-5">Direction</span>
        <SegmentedControl
          label="Direction"
          options={[
            { value: 'DEBIT', label: 'Money out (debit)' },
            { value: 'CREDIT', label: 'Money in (credit)' },
          ]}
          value={values.direction}
          onChange={(direction) => set({ direction })}
        />
        {values.direction === 'CREDIT' && (
          <p className="text-xs text-muted-foreground">
            Money in is kept for manual review and is not matched to vendor payments.
          </p>
        )}
      </div>
      <FormField id={id('amount')} label="Amount" error={errorFor('amount')}>
        <Input
          id={id('amount')}
          inputMode="decimal"
          placeholder="0.00"
          className="text-right tabular-nums"
          value={values.amount}
          onChange={(event) => set({ amount: event.target.value })}
        />
      </FormField>
      <FormField id={id('currency')} label="Currency" error={errorFor('currency')}>
        <Input
          id={id('currency')}
          maxLength={3}
          className="uppercase"
          value={values.currency}
          onChange={(event) => set({ currency: event.target.value.toUpperCase() })}
        />
      </FormField>
      <FormField
        id={id('description')}
        label="Description"
        hint="As it appears on the bank statement."
        className="sm:col-span-2"
      >
        <Input
          id={id('description')}
          maxLength={500}
          value={values.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </FormField>
      <FormField
        id={id('reference')}
        label="Reference"
        hint="A UTR, cheque or invoice number. It helps find the payment."
      >
        <Input
          id={id('reference')}
          maxLength={100}
          value={values.reference}
          onChange={(event) => set({ reference: event.target.value })}
        />
      </FormField>
      <FormField
        id={id('external')}
        label="Bank transaction ID (optional)"
        hint="The bank's own id; it can be recorded only once."
      >
        <Input
          id={id('external')}
          maxLength={100}
          value={values.externalTxnId}
          onChange={(event) => set({ externalTxnId: event.target.value })}
        />
      </FormField>
    </div>
  );
}
