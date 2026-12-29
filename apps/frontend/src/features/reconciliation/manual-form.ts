// State, checks and the request body of the hand-entered bank row form. The API
// stays the authority; these checks only save a round trip.
import { useState } from 'react';
import { z } from 'zod';
import type { BankTransaction, ManualTransactionInput } from '@/types/reconciliation';
import { fromCents, parseCents } from '@/utils/money';

export interface ManualFormValues {
  accountLabel: string;
  txnDate: string;
  direction: ManualTransactionInput['direction'];
  amount: string;
  currency: string;
  description: string;
  reference: string;
  externalTxnId: string;
}

const row = z.object({
  txnDate: z.iso.date('Enter the transaction date'),
  amount: z
    .string()
    .refine((value) => (parseCents(value) ?? 0n) > 0n, 'Enter an amount above zero'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use a three-letter code such as USD'),
});
const withAccount = row.extend({
  accountLabel: z.string().trim().min(1, 'Enter the account name'),
});

/** Today where the user is, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat('en-CA').format(new Date());

export function emptyManualValues(currency: string, accountLabel = ''): ManualFormValues {
  return {
    accountLabel,
    txnDate: today(),
    direction: 'DEBIT',
    amount: '',
    currency,
    description: '',
    reference: '',
    externalTxnId: '',
  };
}

/** The values of a row that is being corrected. */
export function valuesOf(txn: BankTransaction): ManualFormValues {
  const credit = txn.credit !== null;
  return {
    accountLabel: '',
    txnDate: txn.txnDate,
    direction: credit ? 'CREDIT' : 'DEBIT',
    amount: (credit ? txn.credit : txn.debit) ?? '',
    currency: txn.currency,
    description: txn.description ?? '',
    reference: txn.reference ?? '',
    externalTxnId: txn.externalTxnId ?? '',
  };
}

export function useManualForm(initial: ManualFormValues, needsAccount: boolean) {
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const checked = (needsAccount ? withAccount : row).safeParse(values);

  const errorFor = (field: keyof ManualFormValues) =>
    submitted ? checked.error?.issues.find((issue) => issue.path[0] === field)?.message : undefined;

  return {
    values,
    valid: checked.success,
    errorFor,
    /** Marks the form as tried, so problems are shown; true when it can be sent. */
    attempt: () => {
      setSubmitted(true);
      return checked.success;
    },
    set: (change: Partial<ManualFormValues>) => setValues((now) => ({ ...now, ...change })),
    /** Keeps what the next entry usually shares: account, date, direction and currency. */
    clearEntry: () => {
      setSubmitted(false);
      setValues((now) => ({
        ...now,
        amount: '',
        description: '',
        reference: '',
        externalTxnId: '',
      }));
    },
    toBody: (allowDuplicate = false): ManualTransactionInput => {
      const text = (value: string) => value.trim();
      const optional = (key: 'description' | 'reference' | 'externalTxnId') =>
        text(values[key]) ? { [key]: text(values[key]) } : {};
      return {
        txnDate: values.txnDate,
        direction: values.direction,
        amount: fromCents(parseCents(values.amount) ?? 0n),
        currency: values.currency,
        ...optional('description'),
        ...optional('reference'),
        ...optional('externalTxnId'),
        ...(allowDuplicate && { allowDuplicate: true }),
      };
    },
  };
}

export type ManualForm = ReturnType<typeof useManualForm>;
