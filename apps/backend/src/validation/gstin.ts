// Syntactic GSTIN check (docs/13 T003). It never looks anything up: a number
// that passes is well formed, not necessarily registered.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SHAPE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const validState = (code: number) =>
  (code >= 1 && code <= 38) || code === 97 || code === 99;

/** The published mod-36 check character of the first fourteen characters. */
export function gstinCheckCharacter(body: string): string {
  let total = 0;
  for (let index = 0; index < 14; index += 1) {
    const product = ALPHABET.indexOf(body[index]) * (index % 2 === 0 ? 1 : 2);
    total += Math.floor(product / 36) + (product % 36);
  }
  return ALPHABET[(36 - (total % 36)) % 36];
}

export const normalizeGstin = (value: string): string =>
  value.replace(/\s/g, '').toUpperCase();

/** null when well formed, otherwise what is wrong. */
export function gstinError(value: string): string | null {
  const gstin = normalizeGstin(value);
  if (gstin.length !== 15) return 'must have 15 characters';
  if (!SHAPE.test(gstin)) return 'does not follow the GSTIN pattern';
  if (!validState(Number(gstin.slice(0, 2))))
    return 'has an unknown state code';
  if (gstinCheckCharacter(gstin) !== gstin[14]) {
    return 'has a wrong check character';
  }
  return null;
}
