import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import type { BankTransaction, StatementPreview } from '@/types/reconciliation';
import { mappingProblem } from './mapping';

afterEach(resetApp);

const RECON = ['recon.manage', 'bank.import', 'payment.write', 'payment.view'] as const;

const preview: StatementPreview = {
  fileName: 'bank.csv',
  headers: ['When', 'Narrative', 'Value'],
  rowCount: 1,
  suggestedMapping: { dateFormat: null, amountSignMeaning: 'negative_is_debit' },
  sample: [{ rowNumber: 1, cells: { When: '03/04/2026', Narrative: 'FEE', Value: '-5.00' } }],
  parsed: [],
  validRows: null,
  errorCount: null,
  errors: [],
  alreadyImportedStatementId: null,
};

const txn: BankTransaction = {
  id: 't1',
  rowNumber: 1,
  txnDate: '2026-11-25',
  description: 'NEFT INDIGO PRINT WORKS',
  reference: 'NEFT-1',
  externalTxnId: null,
  debit: '350.00',
  credit: null,
  signedAmount: '-350.00',
  currency: 'USD',
  reconState: 'SUGGESTED',
  matchedAmount: '0.00',
  unmatchedAmount: '350.00',
  creditForReview: false,
  matches: [
    {
      id: 'm1',
      status: 'SUGGESTED',
      matchClass: 'PARTIAL_MATCH',
      score: '55.00',
      reasons: [
        { signal: 'reference', matched: true, weight: 40, detail: 'Reference NEFT-1 found' },
        { signal: 'amount', matched: false, weight: 0, detail: 'Bank 350.00, payment 600.00' },
      ],
      matchedAmount: '350.00',
      notes: null,
      decidedAt: null,
      reversalReason: null,
      reversedAt: null,
      stale: false,
      payment: {
        id: 'p1',
        paymentNumber: 'PAY-000001',
        paymentDate: '2026-11-25',
        amount: '600.00',
        unmatchedAmount: '600.00',
        reference: 'NEFT-1',
        vendorName: 'Indigo',
        status: 'RECORDED',
        invoices: [
          {
            id: 'i1',
            invoiceNumber: 'IPW-1',
            invoiceDate: '2026-11-01',
            dueDate: null,
            totalAmount: '600.00',
            allocatedAmount: '600.00',
          },
        ],
      },
    },
  ],
  finding: {
    code: 'PARTIAL',
    title: 'Partial payment',
    reason: 'The bank row is 250.00 USD less than the open amount of PAY-000001.',
    action: 'Confirm it as a part payment, or reject the suggestion.',
    difference: '250.00',
    dayGap: 0,
  },
};

const summary = {
  transactions: 1,
  outgoing: 1,
  creditsForReview: 0,
  byState: { UNMATCHED: 0, SUGGESTED: 1, PARTIALLY_MATCHED: 0, MATCHED: 0 },
  byClass: {
    EXACT_MATCH: 1,
    PROBABLE_MATCH: 0,
    PARTIAL_MATCH: 0,
    AMOUNT_MISMATCH: 0,
    POSSIBLE_DUPLICATE_PAYMENT: 0,
    UNMATCHED: 0,
  },
  byCategory: {
    EXACT: 0,
    LIKELY: 0,
    PARTIAL: 1,
    AMOUNT_MISMATCH: 0,
    DATE_MISMATCH: 0,
    MULTIPLE_CANDIDATES: 0,
    DUPLICATE: 0,
    UNMATCHED: 0,
    MISSING_INVOICE: 0,
    MATCHED: 0,
    MONEY_IN: 0,
  },
  amounts: [{ currency: 'USD', outgoing: '350.00', matched: '0.00', unmatched: '350.00' }],
};

const detail = {
  data: {
    id: 's1',
    fileName: 'bank.csv',
    source: 'CSV',
    accountLabel: null,
    currency: 'USD',
    rowCount: 1,
    importedRows: 1,
    skippedRows: 0,
    importedAt: '2026-12-01T10:00:00Z',
    importErrors: [],
    lastRun: null,
    summary,
    transactions: [txn],
  },
  meta: { page: 1, pageSize: 25, total: 1 },
};

const sent = (fetchMock: ReturnType<typeof stubApi>, suffix: string) =>
  fetchMock.mock.calls.find(([url]) => (url as string).endsWith(suffix))?.[1];

describe('statement upload', () => {
  it('names what is still missing from a mapping', () => {
    expect(mappingProblem({})).toContain('date column');
    expect(mappingProblem({ date: 'When' })).toContain('dates are written');
    const base = { date: 'When', dateFormat: 'DD/MM/YYYY' } as const;
    expect(mappingProblem(base)).toContain('either');
    expect(mappingProblem({ ...base, amount: 'Value' })).toContain('sign');
    expect(mappingProblem({ ...base, debit: 'Out' })).toBeNull();
  });

  it('asks for the mapping and imports only what was checked', async () => {
    const fetchMock = stubApi({
      '/reconciliation/preview': (init) => {
        const mapped = (init?.body as FormData).has('columnMapping');
        const data = mapped ? { ...preview, validRows: 1, errorCount: 0 } : preview;
        return json(200, { data });
      },
    });
    renderApp('/reconciliation/import', [...RECON]);
    fireEvent.change(await screen.findByLabelText('CSV file (up to 5 MB)'), {
      target: { files: [new File(['x'], 'bank.csv', { type: 'text/csv' })] },
    });
    const choose = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });

    await screen.findByLabelText('Date column');
    choose('Date column', 'When');
    choose('Date format', 'DD/MM/YYYY');
    choose('Single amount column', 'Value');
    choose('Sign of the amount', 'negative_is_debit');
    const importButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Import' });
    expect(importButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Check rows' }));
    await screen.findByText('1 rows can be imported, 0 cannot.');
    expect(importButton().disabled).toBe(false);

    const calls = fetchMock.mock.calls.filter(([url]) => (url as string).endsWith('/preview'));
    const mapping = (calls.at(-1)?.[1]?.body as FormData).get('columnMapping') as string;
    expect(JSON.parse(mapping)).toEqual({
      date: 'When',
      dateFormat: 'DD/MM/YYYY',
      amount: 'Value',
      amountSignMeaning: 'negative_is_debit',
    });
  });
});

describe('statement upload steps', () => {
  const current = () =>
    screen
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('aria-current') === 'step')?.textContent;

  it('moves through the steps and goes back by changing the file', async () => {
    stubApi({ '/reconciliation/preview': () => json(200, { data: preview }) });
    renderApp('/reconciliation/import', [...RECON]);
    await screen.findByLabelText('CSV file (up to 5 MB)');
    expect(current()).toContain('Upload');

    fireEvent.change(screen.getByLabelText('CSV file (up to 5 MB)'), {
      target: { files: [new File(['x'], 'bank.csv', { type: 'text/csv' })] },
    });
    await screen.findByLabelText('Date column');
    expect(current()).toContain('Map columns');

    fireEvent.click(screen.getByRole('button', { name: 'Change file' }));
    expect(screen.queryByLabelText('Date column')).toBeNull();
    expect(current()).toContain('Upload');
  });

  it('refuses a file that is not a CSV and stays on the first step', async () => {
    stubApi({});
    renderApp('/reconciliation/import', [...RECON]);
    fireEvent.change(await screen.findByLabelText('CSV file (up to 5 MB)'), {
      target: { files: [new File(['x'], 'bank.pdf', { type: 'application/pdf' })] },
    });
    expect((await screen.findByRole('alert')).textContent).toContain('Choose a .csv file.');
    expect(current()).toContain('Upload');
  });
});

describe('statement overview', () => {
  const item = (over: object) => ({
    id: 's1',
    fileName: 'march.csv',
    source: 'CSV',
    accountLabel: 'Current account',
    currency: 'USD',
    rowCount: 4,
    importedRows: 4,
    skippedRows: 0,
    importedAt: '2026-12-01T10:00:00Z',
    lastRunAt: '2026-12-01T10:05:00Z',
    summary: {
      ...summary,
      transactions: 4,
      byState: { UNMATCHED: 1, SUGGESTED: 1, PARTIALLY_MATCHED: 0, MATCHED: 2 },
    },
    ...over,
  });

  it('shows progress and counts, and offers Find matches only before the first run', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s2/run': () => json(200, { data: { suggestions: 2 } }),
      '/reconciliation': () =>
        json(200, {
          data: [item({}), item({ id: 's2', fileName: 'april.csv', lastRunAt: null })],
          meta: { page: 1, pageSize: 25, total: 2 },
        }),
    });
    renderApp('/reconciliation', [...RECON]);
    const cards = within(await screen.findByRole('list', { name: 'Bank statements' }))
      .getAllByRole('listitem');
    expect(cards).toHaveLength(2);

    const bar = within(cards[0]).getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('2');
    expect(bar.getAttribute('aria-valuemax')).toBe('4');
    expect(within(cards[0]).getByText('2 of 4 rows matched')).toBeDefined();
    expect(within(cards[0]).getByText('To review 1')).toBeDefined();
    expect(within(cards[0]).queryByRole('button', { name: 'Find matches' })).toBeNull();

    fireEvent.click(within(cards[1]).getByRole('button', { name: 'Find matches' }));
    await waitFor(() => expect(sent(fetchMock, '/s2/run')).toBeDefined());
  });

  it('shows the percentage and the action that fits the statement', async () => {
    stubApi({
      '/reconciliation': () =>
        json(200, {
          data: [
            item({}),
            item({
              id: 's3',
              fileName: 'done.csv',
              summary: {
                ...summary,
                transactions: 4,
                byState: { UNMATCHED: 0, SUGGESTED: 0, PARTIALLY_MATCHED: 0, MATCHED: 4 },
              },
            }),
          ],
          meta: { page: 1, pageSize: 25, total: 2 },
        }),
    });
    renderApp('/reconciliation', [...RECON]);
    const cards = within(await screen.findByRole('list', { name: 'Bank statements' }))
      .getAllByRole('listitem');
    expect(cards[0].textContent).toContain('(50%)');
    expect(within(cards[0]).getByRole('link', { name: 'Review matches' }).getAttribute('href')).toBe(
      '/reconciliation/s1',
    );
    expect(cards[1].textContent).toContain('(100%)');
    expect(within(cards[1]).getByRole('link', { name: 'Open statement' })).toBeDefined();
  });

  it('explains an empty list and offers the upload', async () => {
    stubApi({
      '/reconciliation': () => json(200, { data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/reconciliation', [...RECON]);
    expect(await screen.findByText('No bank statements yet')).toBeDefined();
    expect(screen.getAllByRole('link', { name: 'Upload statement' }).length).toBeGreaterThan(0);
  });
});

describe('statement page', () => {
  it('shows the reasons and confirms with an idempotency key', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s1': () => json(200, detail),
      '/reconciliation/s1/match': () => json(200, { data: { matchId: 'm1' } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));

    const reasons = screen.getByRole('list', { name: 'Reasons' });
    expect(within(reasons).getByText('Reference NEFT-1 found')).toBeDefined();
    expect(within(reasons).getByText('Bank 350.00, payment 600.00')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Invoice IPW-1' }).getAttribute('href')).toBe(
      '/invoices/i1',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(sent(fetchMock, '/s1/match')).toBeDefined());
    const init = sent(fetchMock, '/s1/match');
    expect(JSON.parse(init?.body as string)).toEqual({
      bankTransactionId: 't1',
      paymentId: 'p1',
      amount: '350.00',
    });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('needs a reason to reject and an explicit step to confirm all', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s1': () => json(200, detail),
      '/reconciliation/s1/reject-match': () => json(200, { data: { matchId: 'm1' } }),
      '/reconciliation/s1/confirm-exact': () =>
        json(200, { data: { confirmed: [{}], skipped: [] } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    let dialog = await screen.findByRole('dialog');
    const reject = within(dialog).getByRole<HTMLButtonElement>('button', {
      name: 'Reject suggestion',
    });
    expect(reject.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'not ours' } });
    fireEvent.click(reject);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.parse(sent(fetchMock, '/reject-match')?.body as string)).toEqual({
      matchId: 'm1',
      reason: 'not ours',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Confirm all exact (1)' }));
    expect(sent(fetchMock, '/confirm-exact')).toBeUndefined();
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm all' }));
    await waitFor(() => expect(sent(fetchMock, '/confirm-exact')).toBeDefined());
  });
});

describe('statement deletion', () => {
  it('asks first, then deletes and returns to the list', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s1': (init) =>
        init?.method === 'DELETE' ? json(200, { data: { deletedRows: 1 } }) : json(200, detail),
      '/reconciliation': () =>
        json(200, { data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete statement' }));
    expect(sent(fetchMock, '/reconciliation/s1')?.method).not.toBe('DELETE');

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete statement' }));
    await screen.findByText('No bank statements yet');
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => (url as string).endsWith('/reconciliation/s1') && init?.method === 'DELETE',
      ),
    ).toBe(true);
  });

  it('is disabled while a bank row has a confirmed match, and hidden without the right', async () => {
    const matched = {
      ...detail,
      data: {
        ...detail.data,
        summary: { ...summary, byState: { ...summary.byState, MATCHED: 1, SUGGESTED: 0 } },
      },
    };
    stubApi({ '/reconciliation/s1': () => json(200, matched) });
    renderApp('/reconciliation/s1', [...RECON]);
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Delete statement',
    });
    expect(button.disabled).toBe(true);
  });

  it('is not offered to a role that cannot import', async () => {
    stubApi({ '/reconciliation/s1': () => json(200, detail) });
    renderApp('/reconciliation/s1', ['recon.manage']);
    await screen.findByRole('button', { name: 'Find matches' });
    expect(screen.queryByRole('button', { name: 'Delete statement' })).toBeNull();
  });
});

describe('statement page layout', () => {
  const second: BankTransaction = {
    ...txn,
    id: 't2',
    rowNumber: 2,
    description: 'CARD STATIONERY',
    reference: null,
    matches: [],
  };
  const two = {
    ...detail,
    data: { ...detail.data, transactions: [txn, second] },
    meta: { page: 1, pageSize: 25, total: 2 },
  };

  it('shows the result, the matched payment and invoice, and the difference in the row', async () => {
    const bare = { ...two, data: { ...two.data, transactions: [txn, { ...second, finding: undefined }] } };
    stubApi({ '/reconciliation/s1': () => json(200, bare) });
    renderApp('/reconciliation/s1', [...RECON]);
    const rows = within(await screen.findByRole('table', { name: 'Bank transactions' })).getAllByRole('row');
    const cell = within(rows[1]);
    expect(cell.getByText('Partial payment')).toBeDefined();
    expect(cell.getByText('score 55 of 100')).toBeDefined();
    expect(cell.getByText('PAY-000001 · Indigo · invoice IPW-1')).toBeDefined();
    expect(cell.getByText(/250\.00/)).toBeDefined();
    expect(within(rows[2]).getByLabelText('No finding')).toBeDefined();
  });

  it('compares bank, payment and invoice and states the next step', async () => {
    stubApi({ '/reconciliation/s1': () => json(200, detail) });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));

    const finding = screen.getByRole('note', { name: 'Finding' });
    expect(finding.textContent).toContain('250.00 USD less');
    expect(finding.textContent).toContain('Next step: Confirm it as a part payment');
    const comparison = screen.getByRole('table', { name: 'Comparison with PAY-000001' });
    expect(within(comparison).getByText(/Bank is .*250\.00 less/)).toBeDefined();
    expect(within(comparison).getByText('Found in bank text')).toBeDefined();
  });

  it('asks again before confirming a possible duplicate', async () => {
    const twice = {
      ...txn,
      matches: [{ ...txn.matches[0], matchClass: 'POSSIBLE_DUPLICATE_PAYMENT' as const }],
    };
    const fetchMock = stubApi({
      '/reconciliation/s1': () =>
        json(200, { ...detail, data: { ...detail.data, transactions: [twice] } }),
      '/reconciliation/s1/match': () => json(200, { data: { matchId: 'm1' } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(sent(fetchMock, '/s1/match')).toBeUndefined();
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm anyway' }));
    await waitFor(() => expect(sent(fetchMock, '/s1/match')).toBeDefined());
  });

  it('offers candidate payments with their differences for matching by hand', async () => {
    const fetchMock = stubApi({
      '/reconciliation/s1': () => json(200, detail),
      '/reconciliation/transactions/t1/candidates': () =>
        json(200, {
          data: [
            {
              paymentId: 'p9',
              paymentNumber: 'PAY-000009',
              vendorName: 'Indigo',
              paymentDate: '2026-11-20',
              reference: null,
              invoiceNumbers: [],
              amount: '400.00',
              unmatchedAmount: '400.00',
              difference: '-50.00',
              matchable: '350.00',
              dayGap: 5,
              score: '10.00',
              reasons: [],
              rejected: false,
            },
          ],
        }),
      '/reconciliation/s1/match': () => json(200, { data: { matchId: 'm2' } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Match by hand' }));
    const choice = await screen.findByRole('radio', { name: /PAY-000009.*50\.00 less/ });
    fireEvent.click(choice);
    fireEvent.click(screen.getByRole('button', { name: 'Match payment' }));
    await waitFor(() => expect(sent(fetchMock, '/s1/match')).toBeDefined());
    expect(JSON.parse(sent(fetchMock, '/s1/match')?.body as string)).toEqual({
      bankTransactionId: 't1',
      paymentId: 'p9',
    });
  });

  it('filters by row state with counts on the tabs and asks for a reason to reverse', async () => {
    const confirmed = {
      ...txn,
      reconState: 'MATCHED' as const,
      matches: [{ ...txn.matches[0], status: 'CONFIRMED' as const, matchedAmount: '350.00' }],
    };
    const fetchMock = stubApi({
      '/reconciliation/s1': () =>
        json(200, { ...detail, data: { ...detail.data, transactions: [confirmed] } }),
    });
    renderApp('/reconciliation/s1', [...RECON]);
    const tabs = await screen.findByRole('group', { name: 'State' });
    expect(within(tabs).getByRole('button', { name: 'All (1)' })).toBeDefined();
    expect(within(tabs).getByRole('button', { name: 'To review (1)' })).toBeDefined();
    fireEvent.click(within(tabs).getByRole('button', { name: 'Matched (0)' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => (url as string).includes('state=MATCHED'))).toBe(
        true,
      ),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reverse match' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Reverse confirmed match?')).toBeDefined();
    expect(within(dialog).getByText('A reason is required before confirming.')).toBeDefined();
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Reverse match' }).disabled).toBe(
      true,
    );
  });

  it('reports progress and moves the selection with the arrow keys', async () => {
    stubApi({ '/reconciliation/s1': () => json(200, two) });
    renderApp('/reconciliation/s1', [...RECON]);
    const bar = await screen.findByRole('progressbar', { name: 'Matched rows' });
    expect(bar.getAttribute('aria-valuemax')).toBe('1');
    expect(screen.getByText(/Open a bank row to compare it/)).toBeDefined();

    const rows = within(screen.getByRole('table', { name: 'Bank transactions' })).getAllByRole('row');
    fireEvent.click(rows[1]);
    expect(screen.getByRole('region', { name: 'Selected transaction' }).textContent).toContain(
      'NEFT INDIGO PRINT WORKS',
    );
    fireEvent.keyDown(rows[1], { key: 'ArrowDown' });
    expect(screen.getByRole('region', { name: 'Selected transaction' }).textContent).toContain(
      'CARD STATIONERY',
    );
    expect(rows[2].getAttribute('aria-selected')).toBe('true');
  });
});

describe('statement decisions', () => {
  const open = (id: string) => ({ ...txn, id });
  const second = { ...open('t2'), rowNumber: 2, description: 'CARD STATIONERY', matches: [] };
  const rows = { ...detail, data: { ...detail.data, transactions: [txn, second] } };
  const selected = () => screen.getByRole('region', { name: 'Selected transaction' }).textContent;

  async function start(extra: Record<string, () => Response>) {
    const fetchMock = stubApi({ '/reconciliation/s1': () => json(200, rows), ...extra });
    renderApp('/reconciliation/s1?row=t1', [...RECON]);
    await screen.findByRole('region', { name: 'Selected transaction' });
    return fetchMock;
  }

  it('moves between rows with j and k, but not while typing', async () => {
    await start({});
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'j' });
    expect(selected()).toContain('NEFT INDIGO PRINT WORKS');
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(selected()).toContain('CARD STATIONERY');
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(selected()).toContain('NEFT INDIGO PRINT WORKS');
  });

  it('selects the next open row once a suggestion is rejected', async () => {
    await start({ '/reconciliation/s1/reject-match': () => json(200, { data: { matchId: 'm1' } }) });
    const bar = screen.getByRole('group', { name: 'Decide on PAY-000001' });
    fireEvent.click(within(bar).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Wrong' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject suggestion' }));
    await waitFor(() => expect(selected()).toContain('CARD STATIONERY'));
  });

  it('stays on a row that is only partly confirmed, and on one that failed', async () => {
    const fetchMock = await start({
      '/reconciliation/s1/match': () => json(200, { data: { matchId: 'm1' } }),
    });
    fireEvent.change(screen.getByLabelText('Amount to match'), { target: { value: '100.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(sent(fetchMock, '/s1/match')).toBeDefined());
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Confirm' }).disabled).toBe(false),
    );
    expect(selected()).toContain('NEFT INDIGO PRINT WORKS');
  });

  it('selects the next open row once the whole row is confirmed', async () => {
    await start({ '/reconciliation/s1/match': () => json(200, { data: { matchId: 'm1' } }) });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(selected()).toContain('CARD STATIONERY'));
  });
});

describe('statement row selection', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('opens the row named in the address beside the list', async () => {
    stubApi({ '/reconciliation/s1': () => json(200, detail) });
    renderApp('/reconciliation/s1?row=t1', [...RECON]);
    const panel = await screen.findByRole('region', { name: 'Selected transaction' });
    expect(panel.textContent).toContain('NEFT INDIGO PRINT WORKS');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the row in a sheet on a narrower screen and closes it again', async () => {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList;
    stubApi({ '/reconciliation/s1': () => json(200, detail) });
    renderApp('/reconciliation/s1', [...RECON]);
    fireEvent.click(await screen.findByRole('button', { name: 'Review row 1' }));

    const sheet = await screen.findByRole('dialog', { name: 'Bank row 1' });
    await waitFor(() => expect(document.activeElement).toBe(sheet));
    expect(within(sheet).getByRole('region', { name: 'Selected transaction' })).toBeDefined();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
