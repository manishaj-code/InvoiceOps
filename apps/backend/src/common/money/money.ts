import { Decimal } from 'decimal.js';

const Exact = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

const DECIMAL_STRING = /^-?\d+(\.\d+)?$/;
const DEFAULT_SCALE = 2;

/**
 * Immutable exact-decimal amount. Built only from decimal strings (or Prisma
 * Decimals) so a binary float can never enter a financial calculation.
 */
export class Money {
  private constructor(private readonly value: Decimal) {}

  static parse(input: string): Money {
    if (typeof input !== 'string' || !DECIMAL_STRING.test(input)) {
      throw new TypeError('Money.parse expects a plain decimal string');
    }
    return new Money(new Exact(input));
  }

  /** For Prisma.Decimal values read from the database. */
  static fromDecimal(input: { toFixed(): string }): Money {
    return Money.parse(input.toFixed());
  }

  static zero(): Money {
    return new Money(new Exact(0));
  }

  add(other: Money): Money {
    return new Money(this.value.plus(other.value));
  }

  sub(other: Money): Money {
    return new Money(this.value.minus(other.value));
  }

  /** Multiplies by a unitless factor such as a quantity or a tax fraction. */
  mul(factor: string): Money {
    return new Money(this.value.times(Money.parse(factor).value));
  }

  /** This amount's change from `base` in percent, one decimal; null when `base` is zero. */
  percentChangeFrom(base: Money): string | null {
    if (base.value.isZero()) return null;
    return this.value
      .minus(base.value)
      .times(100)
      .dividedBy(base.value.abs())
      .toFixed(1);
  }

  eq(other: Money): boolean {
    return this.value.equals(other.value);
  }

  /** -1, 0 or 1. */
  cmp(other: Money): number {
    return this.value.comparedTo(other.value);
  }

  /** Half-up (away from zero) rounding. */
  round(scale: number = DEFAULT_SCALE): Money {
    return new Money(this.value.toDecimalPlaces(scale));
  }

  /** API/database representation, e.g. "1234.50". */
  toString(scale: number = DEFAULT_SCALE): string {
    const text = this.value.toFixed(scale);
    return /^-0(\.0+)?$/.test(text) ? text.slice(1) : text;
  }

  toJSON(): string {
    return this.toString();
  }
}
