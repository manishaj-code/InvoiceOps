import { Money } from './money';

const m = (value: string) => Money.parse(value);

describe('Money', () => {
  it('adds decimals exactly', () => {
    expect(m('0.10').add(m('0.20')).eq(m('0.30'))).toBe(true);
  });

  it('subtracts and can go negative', () => {
    expect(m('100').sub(m('100.01')).toString()).toBe('-0.01');
  });

  it('multiplies by a decimal factor and rounds half-up', () => {
    expect(m('10.05').mul('0.5').round().toString()).toBe('5.03');
    expect(m('-10.05').mul('0.5').round().toString()).toBe('-5.03');
    expect(m('1.2345').round(3).toString(3)).toBe('1.235');
  });

  it('keeps precision for large amounts', () => {
    expect(m('9999999999999999.99').add(m('0.01')).toString()).toBe(
      '10000000000000000.00',
    );
  });

  it('serialises to a fixed-scale string without negative zero', () => {
    expect(m('1234.5').toString()).toBe('1234.50');
    expect(m('-0.001').toString()).toBe('0.00');
    expect(JSON.stringify({ total: m('5') })).toBe('{"total":"5.00"}');
  });

  it('compares amounts', () => {
    expect(m('1.00').cmp(m('2'))).toBe(-1);
    expect(m('2.00').cmp(m('2'))).toBe(0);
    expect(Money.zero().eq(m('0.00'))).toBe(true);
  });

  it.each(['', 'abc', '1,000.00', '1e5', 'NaN', 'Infinity', ' 1', '0x10'])(
    'rejects %p',
    (input) => {
      expect(() => m(input)).toThrow(TypeError);
    },
  );

  it('rejects numbers so floats cannot enter calculations', () => {
    expect(() => Money.parse(0.1 as unknown as string)).toThrow(TypeError);
  });

  it('reads Prisma-style decimals', () => {
    expect(Money.fromDecimal({ toFixed: () => '12.3' }).toString()).toBe(
      '12.30',
    );
  });
});
