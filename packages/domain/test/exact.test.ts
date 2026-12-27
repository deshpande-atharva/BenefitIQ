import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCents, rational, renderHundredths } from '../src/index.ts';

describe('parseCents', () => {
  it.each([
    ['$0.00', 0n],
    ['0', 0n],
    ['69.0', 6_900n],
    ['$1,234.56', 123_456n],
    ['1234.5', 123_450n],
    ['$1,234,567.01', 123_456_701n],
  ])('parses %s', (text, cents) => {
    expect(parseCents(text)).toEqual({ ok: true, value: cents });
  });

  it('refuses extra decimals instead of rounding', () => {
    expect(parseCents('12.345')).toEqual({ ok: false, error: 'TOO_MANY_DECIMALS' });
    expect(parseCents('12.340')).toEqual({ ok: false, error: 'TOO_MANY_DECIMALS' });
  });

  it.each([
    '',
    '$',
    '-1.00',
    '1,23.00',
    '12,3456',
    '1.',
    '.5',
    '1e3',
    ' 1.00',
    '1.00 ',
    'NaN',
    '$$1',
  ])('rejects %j', (text) => {
    expect(parseCents(text)).toEqual({ ok: false, error: 'MALFORMED_AMOUNT' });
  });

  it('round-trips every amount exactly', async () => {
    await fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 99_999_999_999n }), (cents) => {
        expect(parseCents(renderHundredths(cents))).toEqual({ ok: true, value: cents });
      }),
    );
  });
});

describe('rational', () => {
  it('reduces to lowest terms', () => {
    expect(rational(3_500n, 10_000n)).toEqual({ numerator: 7n, denominator: 20n });
    expect(rational(0n, 10_000n)).toEqual({ numerator: 0n, denominator: 1n });
  });

  it('rejects a zero denominator and negative values', () => {
    expect(() => rational(1n, 0n)).toThrow(RangeError);
    expect(() => rational(-1n, 2n)).toThrow(RangeError);
  });
});
