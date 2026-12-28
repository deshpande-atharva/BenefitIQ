import { rational, type Rational } from '@benefitiq/domain';

declare const unit: unique symbol;

/** Non-negative integer cents. Only `cents()` creates one, so every amount has been checked. */
export type Cents = bigint & { readonly [unit]: 'cents' };

/** One hundred billion dollars. Anything larger is an input error, not a health cost. */
const largestAmount = 10_000_000_000_000n;

export function cents(value: bigint): Cents {
  if (value < 0n || value > largestAmount) throw new RangeError('Amount is out of bounds');
  return value as Cents;
}

export const zero = cents(0n);
export const add = (...amounts: readonly Cents[]): Cents =>
  cents(amounts.reduce<bigint>((sum, amount) => sum + amount, 0n));
/** Throws if the result would be negative. */
export const subtract = (from: Cents, amount: Cents): Cents => cents(from - amount);
export const times = (amount: Cents, count: bigint): Cents => cents(amount * count);
export const least = (first: Cents, ...others: readonly Cents[]): Cents =>
  others.reduce((low, amount) => (amount < low ? amount : low), first);

export type RoundingMode = 'HALF_UP' | 'HALF_EVEN' | 'DOWN' | 'FLOOR' | 'CEILING';

/** Every rounding call names one of these, so each rounding point has a mode, a unit and a source. */
export interface RoundingRule {
  readonly id: string;
  readonly mode: RoundingMode;
  /** The result is a multiple of this many cents. */
  readonly unit: bigint;
  readonly source: string;
}

/** Rounds a non-negative exact value. `DOWN` and `FLOOR` agree because no value is negative. */
export function round(value: Rational, mode: RoundingMode, unitSize: bigint): bigint {
  if (unitSize <= 0n) throw new RangeError('The rounding unit must be positive');
  const divisor = value.denominator * unitSize;
  const quotient = value.numerator / divisor;
  const twice = (value.numerator % divisor) * 2n;
  const up =
    mode === 'CEILING'
      ? twice > 0n
      : mode === 'HALF_UP'
        ? twice >= divisor
        : mode === 'HALF_EVEN'
          ? twice > divisor || (twice === divisor && quotient % 2n === 1n)
          : false;
  return (up ? quotient + 1n : quotient) * unitSize;
}

/** Exact cents that need not be whole, such as a twelfth of an income times a percentage. */
export const reaches = (limit: Rational, amount: Cents): boolean =>
  amount * limit.denominator <= limit.numerator;

/** Multiplies an amount by a rate and rounds as the rule declares. */
export const share = (amount: Cents, rate: Rational, rule: RoundingRule): Cents =>
  cents(round(rational(amount * rate.numerator, rate.denominator), rule.mode, rule.unit));

/** Splits a total by weight. Leftover cents go to the largest remainders, then to earlier parts. */
export function allocate(total: Cents, weights: readonly bigint[]): Cents[] {
  if (weights.some((weight) => weight < 0n)) throw new RangeError('Weights cannot be negative');
  const sum = weights.reduce((running, weight) => running + weight, 0n);
  if (sum === 0n) {
    if (total > 0n) throw new RangeError('Nothing to allocate to');
    return weights.map(() => zero);
  }
  const parts = weights.map((weight, index) => ({
    index,
    whole: (total * weight) / sum,
    remainder: (total * weight) % sum,
  }));
  let left = total - parts.reduce((running, part) => running + part.whole, 0n);
  // Sorting is stable, so equal remainders keep their order.
  const ordered = parts.toSorted((a, b) =>
    a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1,
  );
  const extra = new Set<number>();
  for (const { index } of ordered) {
    if (left === 0n) break;
    extra.add(index);
    left -= 1n;
  }
  return parts.map(({ index, whole }) => cents(extra.has(index) ? whole + 1n : whole));
}
