import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  parseCoinsurance,
  parseCopay,
  parseCostSharing,
  costSharingFromJson,
  rational,
  renderCoinsurance,
  renderCopay,
  toJson,
  type CoinsuranceTerm,
  type CopayTerm,
  type CostSharing,
} from '../src/index.ts';

const unsupported = (reason: string) => ({ status: 'unsupported', reason });
const supported = (value: unknown) => ({ status: 'supported', value });
const copay = (cents: bigint, unit = 'service', deductible = 'exempt') => ({
  kind: 'copay',
  cents,
  unit,
  deductible,
});
const coinsurance = (numerator: bigint, denominator: bigint, deductible = 'exempt') => ({
  kind: 'coinsurance',
  rate: { numerator, denominator },
  deductible,
});

describe('parseCopay', () => {
  it.each([
    ['Not Applicable', { kind: 'notApplicable' }],
    ['No Charge', { kind: 'noCharge', deductible: 'exempt' }],
    ['No Charge after deductible', { kind: 'noCharge', deductible: 'after' }],
    ['$25.00', copay(2_500n)],
    ['$1,250.00', copay(125_000n)],
    ['$25.00 Copay after deductible', copay(2_500n, 'service', 'after')],
    ['$25.00 Copay with deductible', copay(2_500n, 'service', 'with')],
    ['$300.00 Copay per Day', copay(30_000n, 'day')],
    ['$300.00 Copay per Day after deductible', copay(30_000n, 'day', 'after')],
    ['$300.00 Copay per Day with deductible', copay(30_000n, 'day', 'with')],
    ['$300.00 Copay per Stay', copay(30_000n, 'stay')],
    ['$300.00 Copay per Stay after deductible', copay(30_000n, 'stay', 'after')],
    ['$300.00 Copay per Stay with deductible', copay(30_000n, 'stay', 'with')],
  ])('parses %s', (text, value) => {
    expect(parseCopay(text)).toEqual(supported(value));
  });

  it.each([
    ['', 'MISSING_VALUE'],
    ['$25.00 Copay', 'UNRECOGNIZED_FORM'],
    ['$25.00 Copay before deductible', 'UNRECOGNIZED_FORM'],
    ['$25.00 copay after deductible', 'UNRECOGNIZED_FORM'],
    ['25.00', 'UNRECOGNIZED_FORM'],
    ['20.00%', 'UNRECOGNIZED_FORM'],
    ['not applicable', 'UNRECOGNIZED_FORM'],
    ['constructor', 'UNRECOGNIZED_FORM'],
    ['$2,5.00', 'MALFORMED_AMOUNT'],
    ['$25.001', 'TOO_MANY_DECIMALS'],
  ])('rejects %j', (text, reason) => {
    expect(parseCopay(text)).toEqual(unsupported(reason));
  });
});

describe('parseCoinsurance', () => {
  it.each([
    ['Not Applicable', { kind: 'notApplicable' }],
    ['No Charge', { kind: 'noCharge', deductible: 'exempt' }],
    ['No Charge after deductible', { kind: 'noCharge', deductible: 'after' }],
    ['35.00%', coinsurance(7n, 20n)],
    ['0.00%', coinsurance(0n, 1n)],
    ['100.00%', coinsurance(1n, 1n)],
    ['12.75% Coinsurance after deductible', coinsurance(51n, 400n, 'after')],
  ])('parses %s', (text, value) => {
    expect(parseCoinsurance(text)).toEqual(supported(value));
  });

  it.each([
    ['', 'MISSING_VALUE'],
    ['35', 'UNRECOGNIZED_FORM'],
    ['35% after deductible', 'UNRECOGNIZED_FORM'],
    ['$35.00', 'UNRECOGNIZED_FORM'],
    ['x%', 'MALFORMED_AMOUNT'],
    ['33.333%', 'TOO_MANY_DECIMALS'],
    ['100.01%', 'PERCENT_OUT_OF_RANGE'],
  ])('rejects %j', (text, reason) => {
    expect(parseCoinsurance(text)).toEqual(unsupported(reason));
  });
});

describe('parseCostSharing', () => {
  const none = (deductible: string) => ({ kind: 'none', deductible });

  it.each([
    ['Not Applicable', 'Not Applicable', none('exempt')],
    ['Not Applicable', '20.00%', coinsurance(1n, 5n)],
    ['Not Applicable', '0.00%', none('exempt')],
    ['Not Applicable', '0.00% Coinsurance after deductible', none('after')],
    ['Not Applicable', 'No Charge after deductible', none('after')],
    ['$20.00', 'Not Applicable', copay(2_000n)],
    ['No Charge', 'Not Applicable', none('exempt')],
    ['No Charge', 'No Charge', none('exempt')],
    ['No Charge', '0.00%', none('exempt')],
    [
      'No Charge after deductible',
      '20.00% Coinsurance after deductible',
      coinsurance(1n, 5n, 'after'),
    ],
    ['No Charge after deductible', '0.00% Coinsurance after deductible', none('after')],
    ['$0.00', '0.00%', none('exempt')],
    ['$0.00', 'Not Applicable', none('exempt')],
    ['$0.00 Copay after deductible', 'Not Applicable', none('after')],
    [
      '$20.00 Copay after deductible',
      'No Charge after deductible',
      copay(2_000n, 'service', 'after'),
    ],
    [
      '$20.00 Copay after deductible',
      '0.00% Coinsurance after deductible',
      copay(2_000n, 'service', 'after'),
    ],
    [
      '$20.00 Copay with deductible',
      'No Charge after deductible',
      copay(2_000n, 'service', 'with'),
    ],
    [
      '$20.00 Copay with deductible',
      '0.00%',
      { kind: 'copayUntilDeductibleMet', cents: 2_000n, unit: 'service' },
    ],
  ])('interprets %s with %s', (copayText, coinsuranceText, value) => {
    expect(parseCostSharing(copayText, coinsuranceText, 'inNetworkTier1')).toEqual(
      supported(value),
    );
  });

  it.each([
    ['No Charge', '20.00%', 'NO_CHARGE_CONFLICT'],
    ['No Charge', '20.00% Coinsurance after deductible', 'NO_CHARGE_CONFLICT'],
    ['$20.00', 'No Charge', 'NO_CHARGE_CONFLICT'],
    ['No Charge', 'No Charge after deductible', 'DEDUCTIBLE_CONFLICT'],
    ['No Charge after deductible', '20.00%', 'DEDUCTIBLE_CONFLICT'],
    ['$20.00', 'No Charge after deductible', 'DEDUCTIBLE_CONFLICT'],
    ['$20.00', '20.00% Coinsurance after deductible', 'DEDUCTIBLE_CONFLICT'],
    ['$20.00', '0.00% Coinsurance after deductible', 'DEDUCTIBLE_CONFLICT'],
    ['$20.00 Copay after deductible', '0.00%', 'DEDUCTIBLE_CONFLICT'],
    ['$20.00', '0.00%', 'COPAY_DURATION_AMBIGUOUS'],
    [
      '$20.00 Copay with deductible',
      '0.00% Coinsurance after deductible',
      'COPAY_DURATION_AMBIGUOUS',
    ],
    ['$20.00', '20.00%', 'COMBINATION_UNDEFINED'],
    [
      '$20.00 Copay after deductible',
      '20.00% Coinsurance after deductible',
      'COMBINATION_UNDEFINED',
    ],
    [
      '$20.00 Copay with deductible',
      '20.00% Coinsurance after deductible',
      'COMBINATION_UNDEFINED',
    ],
    ['', '20.00%', 'MISSING_VALUE'],
    ['$20.00', 'twenty percent', 'UNRECOGNIZED_FORM'],
  ])('does not interpret %s with %s', (copayText, coinsuranceText, reason) => {
    expect(parseCostSharing(copayText, coinsuranceText, 'inNetworkTier1')).toEqual(
      unsupported(reason),
    );
  });

  it('reads two "Not Applicable" values in tier 2 as no separate tier', () => {
    expect(parseCostSharing('Not Applicable', 'Not Applicable', 'inNetworkTier2')).toEqual(
      supported({ kind: 'noSeparateTier' }),
    );
  });
});

const deductible = fc.constantFrom('exempt' as const, 'after' as const);
const cents = fc.bigInt({ min: 0n, max: 99_999_999n });
const copayTerm: fc.Arbitrary<CopayTerm> = fc.oneof(
  fc.constant({ kind: 'notApplicable' as const }),
  fc.record({ kind: fc.constant('noCharge' as const), deductible }),
  fc.record({
    kind: fc.constant('copay' as const),
    cents,
    unit: fc.constantFrom('service' as const, 'day' as const, 'stay' as const),
    deductible: fc.constantFrom('exempt' as const, 'after' as const, 'with' as const),
  }),
);
const coinsuranceTerm: fc.Arbitrary<CoinsuranceTerm> = fc.oneof(
  fc.constant({ kind: 'notApplicable' as const }),
  fc.record({ kind: fc.constant('noCharge' as const), deductible }),
  fc.record({
    kind: fc.constant('coinsurance' as const),
    rate: fc.bigInt({ min: 0n, max: 10_000n }).map((n) => rational(n, 10_000n)),
    deductible,
  }),
);
const nearMiss = fc
  .array(
    fc.constantFrom(
      '$',
      '%',
      ' ',
      ',',
      '.',
      '0',
      '9',
      '25.00',
      ' Copay',
      ' per Day',
      ' with',
      ' after',
      ' deductible',
      'No Charge',
      'Not Applicable',
      ' Coinsurance',
    ),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(''));

describe('grammar properties', () => {
  it('round-trips every copay term and its text', async () => {
    await fc.assert(
      fc.property(copayTerm, (term) => {
        const text = renderCopay(term);
        expect(parseCopay(text)).toEqual(supported(term));
      }),
    );
  });

  it('round-trips every coinsurance term and its text', async () => {
    await fc.assert(
      fc.property(coinsuranceTerm, (term) => {
        const text = renderCoinsurance(term);
        expect(parseCoinsurance(text)).toEqual(supported(term));
      }),
    );
  });

  it('returns a result for any text and never throws', async () => {
    const text = fc.oneof(
      fc.string({ unit: 'binary' }),
      nearMiss,
      copayTerm.map(renderCopay),
      coinsuranceTerm.map(renderCoinsurance),
    );
    await fc.assert(
      fc.property(
        text,
        text,
        fc.constantFrom(
          'inNetworkTier1' as const,
          'inNetworkTier2' as const,
          'outOfNetwork' as const,
        ),
        (a, b, network) => {
          for (const result of [
            parseCopay(a),
            parseCoinsurance(b),
            parseCostSharing(a, b, network),
          ]) {
            expect(['supported', 'unsupported']).toContain(result.status);
          }
        },
      ),
      { numRuns: 2_000 },
    );
  });
});

it('serializes amounts as strings', () => {
  expect(toJson({ kind: 'coinsurance', rate: rational(1n, 5n), deductible: 'after' })).toEqual({
    kind: 'coinsurance',
    rate: { numerator: '1', denominator: '5' },
    deductible: 'after',
  });
});

describe('stored terms', () => {
  it.each([
    { kind: 'noSeparateTier' },
    { kind: 'none', deductible: 'after' },
    { kind: 'copay', cents: 3_050n, unit: 'day', deductible: 'with' },
    { kind: 'copayUntilDeductibleMet', cents: 0n, unit: 'service' },
    { kind: 'coinsurance', rate: rational(1n, 5n), deductible: 'exempt' },
  ] satisfies CostSharing[])('read back as they were written: $kind', (terms) => {
    expect(costSharingFromJson(JSON.parse(JSON.stringify(toJson(terms))))).toEqual(terms);
  });

  it.each([
    null,
    'none',
    {},
    { kind: 'other' },
    { kind: 'none' },
    { kind: 'none', deductible: 'with' },
    { kind: 'copay', cents: 30, unit: 'day', deductible: 'after' },
    { kind: 'copay', cents: '-30', unit: 'day', deductible: 'after' },
    { kind: 'copay', cents: '30', unit: 'week', deductible: 'after' },
    { kind: 'coinsurance', rate: { numerator: '1', denominator: '0' }, deductible: 'after' },
  ])('are refused when they are not a stored term: %j', (json) => {
    expect(() => costSharingFromJson(json)).toThrow('Not a stored cost-sharing term');
  });
});
