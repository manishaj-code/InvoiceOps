import { MatchClass } from '@prisma/client';
import { Money } from '../../common/money/money';
import type { MatchTxn } from '../../reconciliation/matching/score';
import { proposeInvoiceMatches, ProposalInvoice } from './propose';

const invoice = (over: Partial<ProposalInvoice> = {}): ProposalInvoice => ({
  id: 'inv-1',
  invoiceNumber: 'INV-1001',
  vendorName: 'Acme Supplies Ltd',
  currency: 'USD',
  total: Money.parse('1200.00'),
  dates: ['2026-11-01', '2026-11-30'],
  ...over,
});

const debit = (over: Partial<MatchTxn> = {}): MatchTxn => ({
  id: 'txn-1',
  date: '2026-11-28',
  amount: Money.parse('1200.00'),
  currency: 'USD',
  description: 'Payment INV-1001 Acme Supplies',
  reference: '',
  ...over,
});

const propose = (invoices: ProposalInvoice[], debits: MatchTxn[]) =>
  proposeInvoiceMatches(invoices, debits, 5);

describe('proposeInvoiceMatches', () => {
  it('calls an exact amount with the invoice number an exact match', () => {
    const { proposals, unassignedDebitIds } = propose([invoice()], [debit()]);
    expect(proposals[0]).toMatchObject({
      matchClass: MatchClass.EXACT_MATCH,
      bankTransactionId: 'txn-1',
      ambiguous: false,
    });
    expect(unassignedDebitIds).toEqual([]);
  });

  it('calls an exact amount without the invoice number probable when the vendor is named', () => {
    const { proposals } = propose(
      [invoice()],
      [debit({ description: 'Acme Supplies transfer' })],
    );
    expect(proposals[0].matchClass).toBe(MatchClass.PROBABLE_MATCH);
  });

  it('leaves an exact amount with nothing else to go on unmatched', () => {
    const { proposals, unassignedDebitIds } = propose(
      [invoice({ dates: ['2026-01-01'] })],
      [debit({ description: 'Wire 4471', date: '2026-11-28' })],
    );
    expect(proposals[0].matchClass).toBe(MatchClass.UNMATCHED);
    expect(unassignedDebitIds).toEqual(['txn-1']);
  });

  it('flags a different amount when the invoice number is in the bank text', () => {
    const { proposals } = propose(
      [invoice()],
      [debit({ amount: Money.parse('1300.00') })],
    );
    expect(proposals[0].matchClass).toBe(MatchClass.AMOUNT_MISMATCH);
  });

  it('flags a smaller debit as a partial match', () => {
    const { proposals } = propose(
      [invoice()],
      [debit({ amount: Money.parse('600.00') })],
    );
    expect(proposals[0].matchClass).toBe(MatchClass.PARTIAL_MATCH);
  });

  it('never matches across currencies', () => {
    const { proposals } = propose([invoice()], [debit({ currency: 'EUR' })]);
    expect(proposals[0].matchClass).toBe(MatchClass.UNMATCHED);
  });

  it('says why an invoice without a total or currency is skipped', () => {
    const { proposals } = propose(
      [invoice({ id: 'a', total: null }), invoice({ id: 'b', currency: null })],
      [debit()],
    );
    expect(proposals[0].note).toMatch(/total/);
    expect(proposals[1].note).toMatch(/currency/);
    expect(proposals.every((p) => p.matchClass === MatchClass.UNMATCHED)).toBe(
      true,
    );
  });

  it('gives each debit to one invoice only', () => {
    const { proposals } = propose(
      [invoice({ id: 'a' }), invoice({ id: 'b', invoiceNumber: 'INV-2002' })],
      [debit()],
    );
    const matched = proposals.filter(
      (p) => p.matchClass !== MatchClass.UNMATCHED,
    );
    expect(matched).toHaveLength(1);
    expect(matched[0].invoiceId).toBe('a');
  });

  it('does not call a pair exact when two debits fit equally well', () => {
    const { proposals, unassignedDebitIds } = propose(
      [invoice()],
      [debit({ id: 'txn-1' }), debit({ id: 'txn-2' })],
    );
    expect(proposals[0].ambiguous).toBe(true);
    expect(proposals[0].matchClass).toBe(MatchClass.PROBABLE_MATCH);
    expect(unassignedDebitIds).toHaveLength(1);
  });

  it('is deterministic for the same input', () => {
    const invoices = [invoice({ id: 'a' }), invoice({ id: 'b' })];
    const debits = [debit({ id: 'x' }), debit({ id: 'y' })];
    expect(propose(invoices, debits)).toEqual(propose(invoices, debits));
  });

  it('does not credit date closeness when the invoice has no date', () => {
    const { proposals } = propose(
      [invoice({ dates: [] })],
      [debit({ description: 'Acme Supplies transfer' })],
    );
    const date = proposals[0].reasons.find((r) => r.signal === 'date');
    expect(date?.weight).toBe(0);
    expect(date?.detail).toMatch(/no date/);
  });
});
