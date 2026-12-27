export interface Rational {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

export type AmountError = 'MALFORMED_AMOUNT' | 'TOO_MANY_DECIMALS';
export type Parsed<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

const decimal = /^(\d{1,3}(?:,\d{3})+|\d{1,12})(?:\.(\d+))?$/;

/** Parses a non-negative decimal into hundredths. More than two decimals is an error, never rounded. */
export function parseHundredths(text: string): Parsed<bigint, AmountError> {
  const match = decimal.exec(text);
  if (!match) return { ok: false, error: 'MALFORMED_AMOUNT' };
  const [, whole = '', fraction = ''] = match;
  if (fraction.length > 2) return { ok: false, error: 'TOO_MANY_DECIMALS' };
  return { ok: true, value: BigInt(whole.replaceAll(',', '') + fraction.padEnd(2, '0')) };
}

/** Parses a dollar amount, with or without a leading "$", into integer cents. */
export const parseCents = (text: string): Parsed<bigint, AmountError> =>
  parseHundredths(text.startsWith('$') ? text.slice(1) : text);

export function renderHundredths(value: bigint): string {
  const digits = value.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

function greatestCommonDivisor(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

export function rational(numerator: bigint, denominator: bigint): Rational {
  if (denominator <= 0n || numerator < 0n) throw new RangeError('Expected a non-negative rational');
  const divisor = greatestCommonDivisor(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}
