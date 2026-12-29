import { AppException } from '../../common/exceptions/app.exception';
import {
  fieldValue,
  LineValues,
  planFields,
  planLines,
} from './correction-values';

const line = (id: string, lineNo: number, values: Partial<LineValues>) => ({
  id,
  lineNo,
  description: null,
  unit: null,
  quantity: null,
  unitPrice: null,
  discount: null,
  taxRate: null,
  taxAmount: null,
  lineTotal: null,
  ...values,
});

describe('typed correction values', () => {
  it('stores each kind in its canonical form', () => {
    expect(fieldValue('amount.total', ' 1250.5 ')).toBe('1250.50');
    expect(fieldValue('amount.total', '1000000000000.01')).toBe(
      '1000000000000.01',
    );
    expect(fieldValue('invoice.date', '2026-11-30')).toBe('2026-11-30');
    expect(fieldValue('invoice.currency', 'inr')).toBe('INR');
    expect(fieldValue('tax.cgst.rate', '9')).toBe('9');
    expect(fieldValue('invoice.number', '  A-1 ')).toBe('A-1');
    expect(fieldValue('invoice.number', '   ')).toBeNull();
    expect(fieldValue('amount.total', null)).toBeNull();
  });

  it.each([
    ['amount.total', '1,250.00'],
    ['amount.total', '1,50'],
    ['amount.total', '1.005'],
    ['amount.total', 'twelve'],
    ['invoice.date', '03/04/2026'],
    ['invoice.date', '2026-02-30'],
    ['invoice.currency', '$'],
  ])('refuses %s = %s rather than guessing', (key, value) => {
    expect(() => fieldValue(key, value)).toThrow(AppException);
  });

  it('reports only the fields that change', () => {
    const stored = [
      { id: 'f1', fieldKey: 'amount.total', currentValue: '100.00' },
    ];
    expect(
      planFields(stored, [{ fieldKey: 'amount.total', value: '100' }]),
    ).toEqual([]);
    expect(
      planFields(stored, [
        { fieldKey: 'amount.total', value: '110', reason: ' misread ' },
        { fieldKey: 'invoice.number', value: 'A-1' },
      ]),
    ).toEqual([
      {
        fieldKey: 'amount.total',
        id: 'f1',
        previousValue: '100.00',
        newValue: '110.00',
        reason: 'misread',
      },
      {
        fieldKey: 'invoice.number',
        id: null,
        previousValue: null,
        newValue: 'A-1',
        reason: null,
      },
    ]);
  });
});

describe('line plan', () => {
  const stored = [
    line('a', 1, { description: 'A', quantity: '2', lineTotal: '10' }),
    line('b', 2, { description: 'B' }),
  ];

  it('sees no change in the same values written differently', () => {
    const plan = planLines(stored, [
      { id: 'a', description: 'A', quantity: '2.0000', lineTotal: '10.00' },
      { id: 'b', description: 'B' },
    ]);
    expect(plan.changed).toBe(false);
  });

  it('renumbers after a removal and marks only new or edited lines', () => {
    const plan = planLines(stored, [
      { id: 'b', description: 'B' },
      { description: 'C' },
    ]);
    expect(plan.changed).toBe(true);
    expect(plan.lines.map((l) => [l.id, l.lineNo, l.edited])).toEqual([
      ['b', 1, false],
      [null, 2, true],
    ]);
  });

  it.each([
    [[{ id: 'zz', description: 'x' }]],
    [[{ id: 'a', description: 'x' }, { id: 'a' }]],
    [[{}]],
    [[{ quantity: 'many' }]],
  ])('refuses an unusable list %#', (requested) => {
    expect(() => planLines(stored, requested)).toThrow(AppException);
  });
});
