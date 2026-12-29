// TC-DUP-02…05 (docs/23) on the pure scoring.
import {
  normalizeInvoiceNumber,
  normalizeName,
} from '../common/normalize/identifiers';
import { Comparable, scorePair } from './scoring';
import { levenshteinRatio, nameSimilarity } from './similarity';

const invoice = (extra: Partial<Comparable> = {}): Comparable => ({
  vendorId: 'v1',
  vendorName: 'acme',
  vendorGstin: null,
  numberNorm: normalizeInvoiceNumber('STS/26-27/145'),
  total: '590.00',
  currency: 'INR',
  date: '2026-11-01',
  ...extra,
});

const unlinked = (name: string, extra: Partial<Comparable> = {}) =>
  invoice({ vendorId: null, vendorName: normalizeName(name), ...extra });

describe('duplicate scoring', () => {
  it('TC-DUP-02: same vendor and number is an exact invoice match', () => {
    expect(scorePair(invoice(), invoice())).toMatchObject({
      kind: 'EXACT_INVOICE',
      score: 1,
    });
    expect(scorePair(invoice(), invoice({ date: '2026-10-01' }))).toMatchObject(
      { kind: 'EXACT_INVOICE', score: 0.95 },
    );
  });

  it('TC-DUP-03: same number with another amount is potential', () => {
    const found = scorePair(invoice(), invoice({ total: '600.00' }));

    expect(found?.kind).toBe('POTENTIAL');
    expect(found?.reasons.map((r) => r.signal)).toContain('DIFFERENT_TOTAL');
  });

  it('TC-DUP-04: spelling and legal suffixes do not hide a vendor', () => {
    const a = unlinked('Acme Pvt Ltd');
    const b = unlinked('ACME Private Limited');
    expect(scorePair(a, b)?.kind).toBe('EXACT_INVOICE');

    const similar = scorePair(
      unlinked('Acme Industrial Supplies'),
      unlinked('Acme Industrial Supplie'),
    );
    expect(similar?.kind).toBe('POTENTIAL');
    expect(similar?.reasons[0].signal).toBe('SIMILAR_VENDOR');
  });

  it('flags a near number with the same total within a week', () => {
    const found = scorePair(
      invoice(),
      invoice({ numberNorm: 'STS2627146', date: '2026-11-03' }),
    );

    expect(found?.kind).toBe('POTENTIAL');
    expect(found!.score).toBeGreaterThanOrEqual(0.5);
    expect(found!.score).toBeLessThanOrEqual(0.9);
  });

  it('TC-DUP-05: a monthly invoice with a new number is not flagged', () => {
    expect(
      scorePair(
        invoice({ numberNorm: 'RENT2026110' }),
        invoice({ numberNorm: 'RENT2026120', date: '2026-12-01' }),
      ),
    ).toBeNull();
  });

  it('never matches two different vendor records by name alone', () => {
    expect(scorePair(invoice(), invoice({ vendorId: 'v2' }))?.kind).not.toBe(
      'EXACT_INVOICE',
    );
  });

  it('treats a missing value as unknown, never as equal', () => {
    expect(
      scorePair(
        invoice({ numberNorm: null, total: null }),
        invoice({ numberNorm: null, total: null }),
      ),
    ).toBeNull();
  });

  it('measures text similarity', () => {
    expect(levenshteinRatio('', '')).toBe(1);
    expect(levenshteinRatio('abcd', 'abcf')).toBe(0.75);
    expect(nameSimilarity('harbor cloud', 'summit office')).toBeLessThan(0.3);
  });
});
