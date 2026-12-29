import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { Capability } from '@/types/auth';
import type { InvestigationResult } from '@/types/investigator';

afterEach(resetApp);

const ACCOUNTANT: Capability[] = ['recon.manage', 'bank.import', 'payment.write'];

const result: InvestigationResult = {
  totalRows: 1,
  truncated: false,
  deductionRules: ['TDS 2%'],
  rows: [
    {
      transactionId: 't1',
      txnDate: '2026-11-14',
      description: 'NEFT ACME SUPPLIES',
      reference: '',
      amount: '237800.00',
      currency: 'INR',
      status: 'EXPLAINED',
      warnings: ['Possible double payment: PAY-000001 is already matched.'],
      trace: [
        {
          code: 'PAYMENT',
          outcome: 'NOT_FOUND',
          label: 'Payment',
          detail: 'None recorded',
        },
      ],
      proposals: [
        {
          id: 'a'.repeat(32),
          kind: 'PAY_INVOICES',
          summary: 'Pays INV-1042, less 4100.00 INR (TDS 2%).',
          vendorName: 'Acme Supplies',
          paymentNumber: null,
          amount: '237800.00',
          currency: 'INR',
          deductionRule: 'TDS 2%',
          deductionTotal: '4100.00',
          lines: [
            {
              invoiceId: 'i1',
              invoiceNumber: 'INV-1042',
              outstanding: '241900.00',
              pay: '237800.00',
              deduction: '4100.00',
              remaining: '0.00',
            },
          ],
        },
      ],
    },
  ],
};

const statement = {
  id: 's1',
  fileName: 'bank.csv',
  source: 'CSV',
  accountLabel: null,
  importedRows: 1,
  skippedRows: 0,
  importErrors: [],
  lastRun: null,
  summary: {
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
    byCategory: {},
    amounts: [],
  },
  transactions: [],
};

async function open(capabilities: Capability[]) {
  const fetchMock = stubApi({
    '/reconciliation/s1': () => json(200, { data: statement, meta: { total: 0 } }),
    '/reconciliation/s1/investigate': () => json(200, { data: result }),
    '/explanation/confirm': () => json(200, { data: { paymentId: 'p1', matchId: 'm1' } }),
  });
  renderApp('/reconciliation/s1', capabilities);
  fireEvent.click(await screen.findByRole('button', { name: 'Investigate unmatched rows' }));
  await screen.findByText('Pays INV-1042, less 4100.00 INR (TDS 2%).');
  return fetchMock;
}

const confirmCalls = (fetchMock: Awaited<ReturnType<typeof open>>) =>
  fetchMock.mock.calls.filter(([url]) => (url as string).endsWith('/explanation/confirm'));

describe('investigation panel', () => {
  it('shows the answer and confirms it with its id only', async () => {
    const fetchMock = await open([...ACCOUNTANT, 'adjustment.write']);
    expect(screen.getByText(/Possible double payment/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(confirmCalls(fetchMock)).toHaveLength(1));
    const [url, init] = confirmCalls(fetchMock)[0];
    expect(url).toContain('/reconciliation/transactions/t1/explanation/confirm');
    expect(JSON.parse(init?.body as string)).toEqual({
      proposalId: 'a'.repeat(32),
    });
  });

  it('asks for an Admin when a deduction would be booked', async () => {
    await open(ACCOUNTANT);
    expect(screen.getByText('Booking the deduction needs an Admin.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Confirm' }).disabled).toBe(true);
  });

  it('hides an answer the person rejects and leaves the trace', async () => {
    await open(ACCOUNTANT);
    fireEvent.click(screen.getByRole('button', { name: 'Not this one' }));
    expect(screen.queryByText(/Pays INV-1042/)).toBeNull();
    expect(screen.getByText('None recorded').closest('details')?.open).toBe(true);
  });
});
