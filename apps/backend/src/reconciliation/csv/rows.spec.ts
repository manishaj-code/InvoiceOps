// TC-REC-12 (docs/23): dates, amounts, signs and row identity.
import { detectDateFormat, parseColumnMapping } from './mapping';
import type { ColumnMapping } from './mapping';
import { CsvRecord, toBankRows } from './rows';
import { parseBankAmount, parseBankDate } from './values';

const DEFAULTS = { currency: 'USD', accountLabel: 'Main' };
const SPLIT: ColumnMapping = {
  date: 'Date',
  description: 'Description',
  reference: 'Reference',
  debit: 'Debit',
  credit: 'Credit',
  dateFormat: 'YYYY-MM-DD',
};

const records = (...rows: Record<string, string>[]): CsvRecord[] =>
  rows.map((cells, index) => ({
    rowNumber: index + 1,
    cells: { Date: '2026-11-25', Description: 'FEE', Reference: '', ...cells },
  }));

describe('bank values', () => {
  it('reads a date only in the chosen format', () => {
    expect(parseBankDate('03/04/2026', 'DD/MM/YYYY')).toBe('2026-04-03');
    expect(parseBankDate('03/04/2026', 'MM/DD/YYYY')).toBe('2026-03-04');
    expect(parseBankDate('5-Jan-2026', 'DD-MMM-YYYY')).toBe('2026-01-05');
    expect(parseBankDate('31/02/2026', 'DD/MM/YYYY')).toBeNull();
    expect(parseBankDate('2026-13-01', 'YYYY-MM-DD')).toBeNull();
  });

  it('suggests a date format only when one format fits', () => {
    expect(detectDateFormat(['25/11/2026', '01/12/2026'])).toBe('DD/MM/YYYY');
    expect(detectDateFormat(['03/04/2026'])).toBeNull();
  });

  it.each([
    ['1,234.50', '1234.50'],
    ['12,34,567.00', '1234567.00'],
    ['(500.00)', '-500.00'],
    ['-$1,000', '-1000.00'],
    ['₹ 250.5', '250.50'],
  ])('reads %s', (text, expected) => {
    expect(parseBankAmount(text)?.toString()).toBe(expected);
  });

  it.each(['1.234,50', '12,5', '1.005', 'abc', '(-5)', ''])(
    'refuses %s',
    (text) => {
      expect(parseBankAmount(text)).toBeNull();
    },
  );
});

describe('bank rows', () => {
  it('derives the signed amount from debit and credit columns', () => {
    const { rows } = toBankRows(
      records(
        { Debit: '10.00', Credit: '' },
        { Debit: '', Credit: '2,500.00' },
      ),
      SPLIT,
      DEFAULTS,
    );
    expect(
      rows.map((r) => [r.signedAmount, r.debit, r.credit, r.currency]),
    ).toEqual([
      ['-10.00', '10.00', null, 'USD'],
      ['2500.00', null, '2500.00', 'USD'],
    ]);
  });

  it('follows the chosen meaning of a single amount column', () => {
    const data = records({ Amount: '75.00' });
    const single = {
      date: 'Date',
      amount: 'Amount',
      dateFormat: 'YYYY-MM-DD',
    } as const;
    const read = (
      amountSignMeaning: 'negative_is_debit' | 'positive_is_debit',
    ) =>
      toBankRows(data, { ...single, amountSignMeaning }, DEFAULTS).rows[0]
        .signedAmount;
    expect(read('positive_is_debit')).toBe('-75.00');
    expect(read('negative_is_debit')).toBe('75.00');
  });

  it('reports each unusable row and keeps the others', () => {
    const { rows, errors } = toBankRows(
      records(
        { Date: '25/11/2026', Debit: '1.00' },
        { Debit: '1.00', Credit: '2.00' },
        { Debit: '-4.00' },
        { Debit: '0.00' },
        { Debit: '9.00' },
      ),
      SPLIT,
      DEFAULTS,
    );
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => e.rowNumber)).toEqual([1, 2, 3, 4]);
  });

  it('gives identical rows in one file different identities, stable across files', () => {
    const data = records({ Debit: '5.00' }, { Debit: '5.00' });
    const first = toBankRows(data, SPLIT, DEFAULTS).rows.map(
      (r) => r.rowFingerprint,
    );
    const again = toBankRows(data, SPLIT, DEFAULTS).rows.map(
      (r) => r.rowFingerprint,
    );
    expect(new Set(first).size).toBe(2);
    expect(again).toEqual(first);
  });

  it('identifies a row with a transaction id by that id alone', () => {
    const mapping = { ...SPLIT, externalTxnId: 'Id' };
    const { rows } = toBankRows(
      records({ Debit: '5.00', Id: 'A1' }, { Debit: '7.00', Id: 'A1' }),
      mapping,
      DEFAULTS,
    );
    expect(rows[0].rowFingerprint).toBe(rows[1].rowFingerprint);
  });
});

describe('column mapping', () => {
  const headers = ['Date', 'Amount', 'Debit'];
  const parse = (mapping: object) => () =>
    parseColumnMapping(JSON.stringify(mapping), headers);

  it('needs a date format, a known column and one way to read amounts', () => {
    expect(parse({ date: 'Date', amount: 'Amount' })).toThrow('dateFormat');
    const base = { date: 'Date', dateFormat: 'YYYY-MM-DD' };
    expect(parse(base)).toThrow('either');
    expect(parse({ ...base, amount: 'Amount', debit: 'Debit' })).toThrow(
      'either',
    );
    expect(parse({ ...base, amount: 'Amount' })).toThrow('amountSignMeaning');
    expect(parse({ ...base, debit: 'Nope' })).toThrow('no column');
    expect(parse({ ...base, debit: 'Debit' })()).toEqual({
      ...base,
      debit: 'Debit',
    });
    expect(() => parseColumnMapping('{', headers)).toThrow('JSON');
  });
});
