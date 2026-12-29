// F007: the currency marks printed next to the amounts must agree with the invoice
// currency (error). A difference from the vendor's currency is only a warning. The
// organization's base currency is not compared.
import { failed, passed, skipped } from './helpers';
import type { Rule, ValidationInput } from './types';

const CODES: ReadonlySet<string> = new Set(Intl.supportedValuesOf('currency'));
/** "$" is shared by these, so it only contradicts other currencies. */
const DOLLAR: ReadonlySet<string> = new Set([
  'USD',
  'AUD',
  'CAD',
  'HKD',
  'MXN',
  'NZD',
  'SGD',
]);
const SYMBOLS: [RegExp, string][] = [
  [/₹|(?<![A-Z])RS\.?(?![A-Z])/i, 'INR'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
];
/** An ISO code written directly before or after a number. */
const CODE_BY_AMOUNT =
  /(?<![A-Z])([A-Z]{3})(?=\s*-?\d)|(?<=\d)\s*([A-Z]{3})(?![A-Z])/g;

function printedMarks(input: ValidationInput, currency: string): string[] {
  const texts = input.fields
    .filter((f) => /^(amount|tax)\./.test(f.fieldKey))
    .filter((f) => !f.fieldKey.endsWith('.rate'))
    .flatMap((f) => (f.rawText ? [f.rawText] : []));
  return texts.flatMap((text) => {
    const codes = [...text.matchAll(CODE_BY_AMOUNT)]
      .map((match) => match[1] ?? match[2])
      .filter((code) => CODES.has(code));
    const symbols = SYMBOLS.filter(([mark]) => mark.test(text)).map(
      ([, code]) => code,
    );
    const dollar = text.includes('$') && !DOLLAR.has(currency) ? ['$'] : [];
    return [...codes, ...symbols, ...dollar];
  });
}

export const currencyConsistency: Rule = (input) => {
  const fieldKey = 'invoice.currency';
  const { currency, vendorCurrency } = input;
  if (!currency) {
    return [skipped('F007', 'ERROR', 'No invoice currency', { fieldKey })];
  }
  const printed = printedMarks(input, currency).filter(
    (code) => code !== currency,
  );
  // The document contradicts itself: the invoice cannot go on until it is corrected.
  if (printed.length > 0) {
    return [
      failed('F007', 'ERROR', 'Currency is inconsistent', {
        fieldKey,
        expected: currency,
        actual: [...new Set(printed)].join(', '),
      }),
    ];
  }
  // A vendor may bill in another currency. Nothing on the invoice can be corrected
  // then, so the difference is shown to the reviewer and does not block.
  if (vendorCurrency && vendorCurrency !== currency) {
    return [
      failed('F007', 'WARNING', 'Currency differs from the vendor’s currency', {
        fieldKey,
        expected: vendorCurrency,
        actual: currency,
      }),
    ];
  }
  return [passed('F007', 'ERROR', 'Currency is consistent', { fieldKey })];
};
