/**
 * Money arithmetic on decimal strings, held as whole hundredths in a BigInt so
 * that no float is ever involved. Mirrors the backend `Money` rules: at most 16
 * whole digits and 2 decimals. The API remains the authority on every amount.
 */
const UNSIGNED = /^\d{1,16}(\.\d{0,2})?$/;

/** Null when the text is not an amount. A trailing point is accepted. */
export function parseCents(value: string, options: { signed?: boolean } = {}): bigint | null {
  const text = value.trim();
  const negative = text.startsWith('-');
  if (negative && !options.signed) return null;
  const digits = negative ? text.slice(1) : text;
  if (!UNSIGNED.test(digits)) return null;
  const [whole, fraction = ''] = digits.split('.');
  const cents = BigInt(whole + fraction.padEnd(2, '0'));
  return negative ? -cents : cents;
}

/** A value the API sent; anything else is a defect worth failing loudly on. */
export function apiCents(value: string): bigint {
  const cents = parseCents(value, { signed: true });
  if (cents === null) throw new Error(`Not a money amount: ${value}`);
  return cents;
}

export function fromCents(cents: bigint): string {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function compareAmounts(a: string, b: string): number {
  const difference = apiCents(a) - apiCents(b);
  return difference === 0n ? 0 : difference > 0n ? 1 : -1;
}
