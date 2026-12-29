// Deterministic ids, dates and invoice arithmetic shared by seed and demo assets.
import { createHash } from 'node:crypto';
import { Money } from '../../apps/backend/src/common/money/money';
import { InvoiceSpec, TAX_COMPONENTS } from './dataset';

/** Stable UUID from a readable name, so reruns produce identical rows. */
export function seedId(name: string): string {
  const hex = createHash('sha256')
    .update(`invoiceops-seed:${name}`)
    .digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export const DEMO_ORG_ID = seedId('org');

/** Midnight UTC, the representation Prisma uses for @db.Date columns. */
export function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

export function addDays(iso: string, days: number): string {
  const date = day(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function invoiceTotals(spec: InvoiceSpec) {
  const lines = spec.lines.map(([description, quantity, unitPrice], index) => ({
    lineNo: index + 1,
    description,
    quantity,
    unitPrice,
    lineTotal: Money.parse(unitPrice).mul(quantity).round(),
  }));
  const subtotal = lines.reduce(
    (sum, line) => sum.add(line.lineTotal),
    Money.zero(),
  );
  const taxes = TAX_COMPONENTS[spec.tax].map(({ kind, rate }) => ({
    kind,
    rate,
    // Percent to fraction without leaving decimal arithmetic.
    amount: subtotal.mul(rate).mul('0.01').round(),
  }));
  const taxTotal = taxes.reduce(
    (sum, tax) => sum.add(tax.amount),
    Money.zero(),
  );
  const total = subtotal.add(taxTotal).add(Money.parse(spec.totalError ?? '0'));
  return {
    lines,
    subtotal,
    taxes,
    taxTotal: taxes.length ? taxTotal : null,
    total,
  };
}
