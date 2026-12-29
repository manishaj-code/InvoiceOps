import { parseAmount, parseCurrency, parseDate } from './value-parsers';

describe('value parsers', () => {
  it.each([
    ['1,125.80', 'en-US', '1125.80'],
    ['₹1,18,000.00', 'en-IN', '118000.00'],
    ['USD 500', 'en-US', '500.00'],
    ['(41.25)', 'en-US', '-41.25'],
    ['1.234,56 €', 'de-DE', '1234.56'],
    ['0.00', 'en-US', '0.00'],
  ])('reads the amount %s (%s)', (text, locale, value) => {
    expect(parseAmount(text, locale).value).toBe(value);
  });

  it.each(['', 'N/A', '4,50', '12.345', '1,234.56.7', '10 to 20'])(
    'does not guess an amount from "%s"',
    (text) => {
      expect(parseAmount(text, 'en-US').value).toBeNull();
    },
  );

  it('marks a numeric date that the other day order also reads', () => {
    expect(parseDate('03/04/2026', 'DMY')).toEqual({
      value: '2026-04-03',
      ambiguous: true,
    });
    expect(parseDate('03/04/2026', 'MDY').value).toBe('2026-03-04');
    expect(parseDate('15/12/2026', 'MDY')).toEqual({
      value: '2026-12-15',
      ambiguous: false,
    });
  });

  it('reads written dates and refuses impossible or two-digit ones', () => {
    expect(parseDate('Dec 9, 2026', 'DMY').value).toBe('2026-12-09');
    expect(parseDate('9 December 2026', 'MDY').value).toBe('2026-12-09');
    expect(parseDate('2026-02-30', 'DMY').value).toBeNull();
    expect(parseDate('09/12/26', 'DMY').value).toBeNull();
  });

  it('reads a month name between hyphens or slashes, as printed on GST invoices', () => {
    expect(parseDate('15-Dec-2026', 'DMY')).toEqual({
      value: '2026-12-15',
      ambiguous: false,
    });
    expect(parseDate('29/Dec/2026', 'DMY').value).toBe('2026-12-29');
    expect(parseDate('29.Dec.2026', 'DMY').value).toBe('2026-12-29');
  });

  it('reads a currency only when one is named', () => {
    expect(parseCurrency('inr').value).toBe('INR');
    expect(parseCurrency('Rs. 500').value).toBe('INR');
    expect(parseCurrency('$').value).toBeNull();
    expect(parseCurrency('$', 'CAD').value).toBe('CAD');
  });
});
