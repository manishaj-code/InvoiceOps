import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { BankTransaction } from '@/types/reconciliation';
import { emptyManualValues, valuesOf } from './manual-form';

afterEach(resetApp);

const CAPS = ['recon.manage', 'bank.import', 'payment.write', 'payment.view'] as const;

const row: BankTransaction = {
  id: 't1',
  rowNumber: 1,
  txnDate: '2026-12-10',
  description: 'NEFT Indigo',
  reference: 'UTR-1',
  externalTxnId: null,
  debit: '5000.00',
  credit: null,
  signedAmount: '-5000.00',
  currency: 'USD',
  reconState: 'UNMATCHED',
  matchedAmount: '0.00',
  unmatchedAmount: '5000.00',
  creditForReview: false,
  matches: [],
};

const summary = {
  transactions: 1,
  outgoing: 1,
  creditsForReview: 0,
  byState: { UNMATCHED: 1, SUGGESTED: 0, PARTIALLY_MATCHED: 0, MATCHED: 0 },
  byClass: {
    EXACT_MATCH: 0,
    PROBABLE_MATCH: 0,
    PARTIAL_MATCH: 0,
    AMOUNT_MISMATCH: 0,
    POSSIBLE_DUPLICATE_PAYMENT: 0,
    UNMATCHED: 1,
  },
  byCategory: {
    EXACT: 0,
    LIKELY: 0,
    PARTIAL: 0,
    AMOUNT_MISMATCH: 0,
    DATE_MISMATCH: 0,
    MULTIPLE_CANDIDATES: 0,
    DUPLICATE: 0,
    UNMATCHED: 1,
    MISSING_INVOICE: 0,
    MATCHED: 0,
    MONEY_IN: 0,
  },
  amounts: [{ currency: 'USD', outgoing: '5000.00', matched: '0.00', unmatched: '5000.00' }],
};

const statement = (source: 'CSV' | 'MANUAL', transactions = [row]) =>
  json(200, {
    data: {
      id: 's1',
      fileName: source === 'MANUAL' ? 'Manual entries · HDFC' : 'bank.csv',
      source,
      accountLabel: 'HDFC',
      currency: 'USD',
      rowCount: 1,
      importedRows: 1,
      skippedRows: 0,
      importedAt: '2026-12-01T10:00:00Z',
      importErrors: [],
      lastRun: null,
      summary,
      transactions,
    },
    meta: { page: 1, pageSize: 25, total: transactions.length },
  });

const call = (fetchMock: ReturnType<typeof stubApi>, suffix: string, method: string) =>
  fetchMock.mock.calls.find(
    ([url, init]) => (url as string).endsWith(suffix) && init?.method === method,
  )?.[1];
const bodyOf = (init: RequestInit | undefined) => JSON.parse(init?.body as string) as object;

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const fill = () => {
  type('Account name', 'HDFC Current');
  type('Transaction date', '2026-12-10');
  type('Amount', '1250.5');
  type('Description', 'NEFT Indigo');
  type('Reference', 'UTR-1');
};

const added = {
  data: { statementId: 's1', transaction: { ...row, signedAmount: '-1250.50' } },
};

describe('manual entry form values', () => {
  it('starts with the organization currency and today', () => {
    expect(emptyManualValues('INR', 'HDFC')).toMatchObject({
      currency: 'INR',
      accountLabel: 'HDFC',
      direction: 'DEBIT',
      amount: '',
    });
  });

  it('turns a stored row back into form values, credit or debit', () => {
    expect(valuesOf(row)).toMatchObject({ direction: 'DEBIT', amount: '5000.00' });
    expect(
      valuesOf({ ...row, debit: null, credit: '40.00', signedAmount: '40.00' }),
    ).toMatchObject({ direction: 'CREDIT', amount: '40.00' });
  });
});

describe('reconciliation page', () => {
  it('offers both ways in to someone who may import', async () => {
    stubApi({
      '/reconciliation': () => json(200, { data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/reconciliation', [...CAPS]);
    await screen.findByText('No bank statements yet');
    expect(
      screen.getAllByRole('link', { name: 'Add transaction' })[0].getAttribute('href'),
    ).toBe('/reconciliation/add');
    expect(screen.getAllByRole('link', { name: 'Upload statement' }).length).toBeGreaterThan(0);
  });

  it('offers neither without the import permission', async () => {
    stubApi({
      '/reconciliation': () => json(200, { data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/reconciliation', ['recon.manage']);
    await screen.findByText('No bank statements yet');
    expect(screen.queryByRole('link', { name: 'Add transaction' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Upload statement' })).toBeNull();
  });
});

describe('add transaction page', () => {
  it('names what is missing and sends nothing', async () => {
    const fetchMock = stubApi({});
    renderApp('/reconciliation/add', [...CAPS]);
    fireEvent.click(await screen.findByRole('button', { name: 'Save transaction' }));
    expect(await screen.findByText('Enter the account name')).toBeDefined();
    expect(screen.getByText('Enter an amount above zero')).toBeDefined();
    expect(call(fetchMock, '/reconciliation/transactions', 'POST')).toBeUndefined();
  });

  it('saves the row, then finds matches for its statement', async () => {
    const fetchMock = stubApi({
      '/reconciliation/transactions': () => json(201, added),
      '/reconciliation/s1/run': () => json(200, { data: { suggestions: 1 } }),
      '/reconciliation/s1': () => statement('MANUAL'),
    });
    renderApp('/reconciliation/add', [...CAPS]);
    await screen.findByLabelText('Account name');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));

    expect(await screen.findByText('Transaction added')).toBeDefined();
    expect(bodyOf(call(fetchMock, '/reconciliation/transactions', 'POST'))).toEqual({
      accountLabel: 'HDFC Current',
      txnDate: '2026-12-10',
      direction: 'DEBIT',
      amount: '1250.50',
      currency: 'USD',
      description: 'NEFT Indigo',
      reference: 'UTR-1',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Find matches' }));
    await waitFor(() => expect(call(fetchMock, '/reconciliation/s1/run', 'POST')).toBeDefined());
    expect(await screen.findByRole('heading', { name: 'Manual entries · HDFC' })).toBeDefined();
  });

  it('keeps the account and date for the next entry', async () => {
    stubApi({ '/reconciliation/transactions': () => json(201, added) });
    renderApp('/reconciliation/add', [...CAPS]);
    await screen.findByLabelText('Account name');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save and add another' }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Amount').value).toBe(''),
    );
    expect(screen.getByLabelText<HTMLInputElement>('Account name').value).toBe('HDFC Current');
    expect(screen.getByLabelText<HTMLInputElement>('Transaction date').value).toBe(
      '2026-12-10',
    );
  });

  it('asks before adding a row that looks like one already recorded', async () => {
    let attempts = 0;
    const fetchMock = stubApi({
      '/reconciliation/transactions': () => {
        attempts += 1;
        return attempts === 1
          ? json(409, {
              error: {
                code: 'CONFLICT',
                message: 'A row with the same date, amount and text is already recorded.',
                details: { reason: 'POSSIBLE_DUPLICATE', transactionId: 't0' },
              },
            })
          : json(201, added);
      },
    });
    renderApp('/reconciliation/add', [...CAPS]);
    await screen.findByLabelText('Account name');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add as a separate transaction' }));

    expect(await screen.findByText('Transaction added')).toBeDefined();
    expect(bodyOf(call(fetchMock, '/reconciliation/transactions', 'POST'))).not.toHaveProperty(
      'allowDuplicate',
    );
    const second = fetchMock.mock.calls.filter(([url]) =>
      (url as string).endsWith('/reconciliation/transactions'),
    )[1][1];
    expect(bodyOf(second)).toMatchObject({ allowDuplicate: true });
  });

  it('does not offer to add anyway when the bank id is already recorded', async () => {
    const fetchMock = stubApi({
      '/reconciliation/transactions': () =>
        json(409, {
          error: {
            code: 'CONFLICT',
            message: 'Transaction T1 is already recorded',
            details: { reason: 'DUPLICATE_EXTERNAL_ID' },
          },
        }),
    });
    renderApp('/reconciliation/add', [...CAPS]);
    await screen.findByLabelText('Account name');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
    await waitFor(() => expect(call(fetchMock, '/reconciliation/transactions', 'POST')).toBeDefined());
    // The request has finished and the form is usable again; no override is offered.
    await waitFor(() =>
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Save transaction' }).disabled,
      ).toBe(false),
    );
    expect(screen.queryByRole('button', { name: 'Add as a separate transaction' })).toBeNull();
    expect(screen.queryByText('Transaction added')).toBeNull();
  });

  it('needs the import permission', async () => {
    stubApi({});
    renderApp('/reconciliation/add', ['recon.manage']);
    expect(screen.queryByLabelText('Account name')).toBeNull();
    await waitFor(() => expect(screen.queryByText('Add bank transaction')).toBeNull());
  });
});

describe('a statement entered by hand', () => {
  it('offers to add, edit and delete rows without a confirmed match', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s1': () => statement('MANUAL'),
      '/reconciliation/transactions/t1': (init) =>
        init?.method === 'DELETE'
          ? json(200, { data: { transactionId: 't1', statementId: 's1' } })
          : json(200, { data: { ...row, signedAmount: '-5100.00' } }),
    });
    renderApp('/reconciliation/s1', [...CAPS]);
    expect(
      (await screen.findByRole('link', { name: 'Add transaction' })).getAttribute('href'),
    ).toBe('/reconciliation/add?account=HDFC');
    expect(screen.getByText(/1 transactions entered by hand/)).toBeDefined();

    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit row' }));
    const form = screen.getByRole('form', { name: 'Edit this row' });
    const amount = form.querySelector('input[id$="-amount"]') as HTMLInputElement;
    expect(amount.value).toBe('5000.00');
    fireEvent.change(amount, { target: { value: '5100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(call(fetchMock, '/transactions/t1', 'PATCH')).toBeDefined());
    expect(bodyOf(call(fetchMock, '/transactions/t1', 'PATCH'))).toMatchObject({
      direction: 'DEBIT',
      amount: '5100.00',
      txnDate: '2026-12-10',
      reference: 'UTR-1',
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete row' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete transaction' }));
    await waitFor(() => expect(call(fetchMock, '/transactions/t1', 'DELETE')).toBeDefined());
  });

  it('does not offer to change a row with a confirmed match', async () => {
    const matched: BankTransaction = {
      ...row,
      reconState: 'MATCHED',
      matches: [
        {
          id: 'm1',
          status: 'CONFIRMED',
          matchClass: 'EXACT_MATCH',
          score: '100.00',
          reasons: [],
          matchedAmount: '5000.00',
          notes: null,
          decidedAt: '2026-12-11T10:00:00Z',
          reversalReason: null,
          reversedAt: null,
          stale: false,
          payment: null,
        },
      ],
    };
    stubApi({ '/reconciliation/s1': () => statement('MANUAL', [matched]) });
    renderApp('/reconciliation/s1', [...CAPS]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    expect(screen.queryByRole('button', { name: 'Edit row' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete row' })).toBeNull();
  });

  it('does not offer to change a row that came from a file', async () => {
    stubApi({ '/reconciliation/s1': () => statement('CSV') });
    renderApp('/reconciliation/s1', [...CAPS]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    expect(screen.queryByRole('button', { name: 'Edit row' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add transaction' })).toBeNull();
  });
});
