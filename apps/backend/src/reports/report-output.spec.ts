import { neutralise, toCsv, totalsOf } from './report-output';
import type { ReportColumn } from './report.types';

const columns: ReportColumn[] = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'currency', label: 'Currency', type: 'text' },
  { key: 'total', label: 'Total', type: 'money' },
];

describe('report output', () => {
  it.each(['=1+1', '+cmd', '-cmd|calc', '@SUM(A1)', '\t=1', '\r=1'])(
    'neutralises the formula start of %j',
    (value) => {
      expect(neutralise(value)).toBe(`'${value}`);
    },
  );

  it('leaves ordinary text and negative amounts alone', () => {
    expect(neutralise('Acme - North')).toBe('Acme - North');
    expect(neutralise('-12.50')).toBe('-12.50');
  });

  it('quotes CSV fields that hold separators and leaves blanks empty', () => {
    const csv = toCsv(columns, [
      { name: 'A, "B"\nC', currency: null, total: '1.00' },
    ]).toString('utf8');
    expect(csv).toBe('\uFEFFName,Currency,Total\r\n"A, ""B""\nC",,1.00\r\n');
  });

  it('totals money exactly and per currency', () => {
    const totals = totalsOf(columns, [
      { currency: 'USD', total: '0.10' },
      { currency: 'USD', total: '0.20' },
      { currency: 'INR', total: '5.00' },
      { currency: 'INR', total: null },
      // No amount and no currency: no group of its own.
      { currency: null, total: null },
    ]);
    expect(totals).toEqual([
      { currency: 'INR', values: { total: '5.00' } },
      { currency: 'USD', values: { total: '0.30' } },
    ]);
  });

  it('has no totals without a money column', () => {
    expect(totalsOf(columns.slice(0, 2), [{ currency: 'USD' }])).toEqual([]);
  });
});
