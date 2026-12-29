import { normalizeInvoiceNumber, normalizeName } from './identifiers';

describe('normalizeInvoiceNumber', () => {
  it.each([
    ['sum-2026-00432', 'SUM202600432'],
    [' STS/26-27/118 ', 'STS2627118'],
    ['000123', '123'],
    ['0', '0'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeInvoiceNumber(input)).toBe(expected);
  });
});

describe('normalizeName', () => {
  it.each([
    ['Summit Office Supplies LLC', 'summit office supplies'],
    ['Saffron Tech Solutions Pvt. Ltd.', 'saffron tech solutions'],
    ['  Cedar   Logistics Co', 'cedar logistics'],
    ['Limited', 'limited'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeName(input)).toBe(expected);
  });
});
