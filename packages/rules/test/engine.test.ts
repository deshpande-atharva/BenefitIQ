import { readdirSync, readFileSync } from 'node:fs';
import { rational } from '@benefitiq/domain';
import { describe, expect, it } from 'vitest';
import { resultHash } from '../hash/sha256.ts';
import * as api from '../src/index.ts';
import {
  allocate,
  assumptions,
  canonicalize,
  cents,
  compare,
  evaluate,
  findScenario,
  parameter,
  parameters,
  round,
  scenarioLibrary,
  serviceMappings,
  subtract,
  type CareEvent,
  type Household,
  type PlanVariant,
  type Scenario,
} from '../src/index.ts';
import {
  adult,
  benefit,
  event,
  household,
  knownCents,
  limit,
  member,
  names,
  noModifiers,
  plan,
  rate,
  scenario,
  snapshot,
  usd,
} from './support/fixtures.ts';

const sourceDirectory = new URL('../src/', import.meta.url);
const sources = readdirSync(sourceDirectory, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts'))
  .map((name) => ({
    name,
    text: readFileSync(new URL(name.replaceAll('\\', '/'), sourceDirectory), 'utf8'),
  }));

const run = (variant: PlanVariant, care: Scenario, people: Household = household()) => {
  const result = evaluate({
    snapshot: snapshot(variant),
    countyFips: '99001',
    variantId: variant.variantId,
    household: people,
    scenario: care,
  });
  if (result.status !== 'EVALUATED') throw new Error('Expected an evaluation');
  return result;
};

describe('purity', () => {
  it('imports only its own files and the domain package', () => {
    expect(sources.length).toBeGreaterThan(10);
    for (const { name, text } of sources) {
      for (const [, specifier = ''] of text.matchAll(/(?:from|import\()\s*'([^']+)'/g))
        expect(
          specifier.startsWith('.') || specifier === '@benefitiq/domain',
          `${name}: ${specifier}`,
        ).toBe(true);
    }
  });

  it('never reads a clock, randomness, the environment or a float parser', () => {
    const banned =
      /\b(?:Date|performance|crypto|process|globalThis|parseFloat|toFixed)\b(?!')|Math\.(?:random|round)|\bNumber\(/;
    for (const { name, text } of sources) {
      const code = text.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*|'(?:[^'\\]|\\.)*'/g, '');
      expect(banned.exec(code)?.[0], name).toBeUndefined();
    }
  });
});

describe('numbers', () => {
  it('rounds halves as each mode declares', () => {
    const half = (numerator: bigint) => rational(numerator, 2n);
    expect(round(half(5n), 'HALF_UP', 1n)).toBe(3n);
    expect(round(half(5n), 'HALF_EVEN', 1n)).toBe(2n);
    expect(round(half(7n), 'HALF_EVEN', 1n)).toBe(4n);
    expect(round(half(5n), 'DOWN', 1n)).toBe(2n);
    expect(round(half(5n), 'FLOOR', 1n)).toBe(2n);
    expect(round(half(5n), 'CEILING', 1n)).toBe(3n);
    expect(round(half(4n), 'CEILING', 1n)).toBe(2n);
    // 45 CFR 156.130(d): $6,350 times the 2027 index, rounded down to a multiple of $50.
    const exact = rational(635_000n * 18_916_224_814n, 10_000_000_000n);
    expect(round(exact, 'DOWN', 5_000n)).toBe(1_200_000n);
    expect(() => round(half(1n), 'DOWN', 0n)).toThrow(RangeError);
  });

  it('gives leftover cents to the largest remainders, then to earlier parts', () => {
    expect(allocate(cents(100n), [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(allocate(cents(10n), [1n, 2n, 4n])).toEqual([1n, 3n, 6n]);
    expect(allocate(cents(0n), [0n, 0n])).toEqual([0n, 0n]);
    expect(() => allocate(cents(1n), [0n])).toThrow('Nothing to allocate to');
    expect(() => allocate(cents(1n), [2n, -1n])).toThrow('Weights cannot be negative');
  });

  it('refuses amounts that are negative or absurd', () => {
    expect(() => cents(-1n)).toThrow(RangeError);
    expect(() => cents(10n ** 13n + 1n)).toThrow(RangeError);
    expect(cents(10n ** 13n)).toBe(10n ** 13n);
    expect(() => subtract(cents(1n), cents(2n))).toThrow(RangeError);
  });

  it('serializes canonically and refuses values that could vary', async () => {
    expect(canonicalize({ b: 1n, a: [true, null, -0, 'é"'], c: undefined })).toBe(
      '{"a":[true,null,0,"é\\""],"b":"1"}',
    );
    for (const value of [0.5, NaN, Infinity, new Map(), undefined, () => 1])
      expect(() => canonicalize(value)).toThrow(TypeError);
    // SHA-256 of the two bytes "{}".
    expect(await resultHash({})).toBe(
      '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',
    );
  });
});

describe('parameters', () => {
  it('records a source, date and cadence for every entry', () => {
    expect(new Set(parameters.map((item) => item.id)).size).toBe(parameters.length);
    for (const item of parameters) {
      expect(item.source).not.toBe('');
      expect(item.sourceUrl.startsWith('https://') || item.source.startsWith('ASSUMPTION')).toBe(
        true,
      );
      expect(item.retrievedOn).toMatch(/^2026-12-\d\d$/);
      if (item.supersededBy !== null)
        expect(parameters.map((other) => other.id)).toContain(item.supersededBy);
    }
  });

  it('traces the superseded 2026 limit and refuses to use it', () => {
    expect(parameter('moop-self-only-2026', 'CENTS').amount).toBe(usd('10600'));
    expect(parameter('moop-other-2026', 'CENTS').amount).toBe(usd('21200'));
    expect(parameter('moop-self-only-2027', 'CENTS').amount).toBe(usd('12000'));
    expect(() => parameter('moop-self-only-2026-original', 'CENTS')).toThrow(
      'was superseded by moop-self-only-2026',
    );
    expect(() => parameter('moop-self-only-2027', 'RATE')).toThrow('is not in RATE');
    expect(() => parameter('missing', 'RATE')).toThrow('No parameter missing');
  });

  it('holds the required contribution percentages exactly', () => {
    expect(parameter('required-contribution-2026', 'RATE').rate).toEqual(rational(996n, 10_000n));
    expect(parameter('required-contribution-2027', 'RATE').rate).toEqual(rational(1022n, 10_000n));
  });
});

describe('scenario library', () => {
  // Published versions never change. A new hash here means a new version is needed, not a new pin.
  const pins = {
    'cms-having-a-baby@1': '54fdb50b2348456334bd8e8dd9d4243fb7eb2a83d0393dca8bfdf6857ff6ae85',
    'cms-managing-diabetes@1': 'a4eee725b86a7f134087f374e6ababe7d8e3a512c2b213b9764315008fcc7bdf',
    'cms-simple-fracture@1': '5305e5b46eb2b7df8b4237380a866c73f14702aa0ad7ace7f87944e006fece9a',
    'expected-recurring@1': '4538a752316ad0941061ebf044a539d2865b6e40eedd4a94a004a8d3d0ee2fb7',
    'high-use@1': '65532594e818a0540ea7d8b5d7b453a57fddfb5fb9b151601bf8592c7ec0c11e',
    'low-use@1': 'dad77b84b8282715c440258a510eb98096288215e30da256c61e2618923cc577',
    'no-use@1': '36bf94fe2ab7ff9259393107bb77454db17921d36a5043b77dd1e6f068cc2183',
    'planned-procedure@1': '2602746731776bb67fa34ecb828c6c833602047d8e064035eda99d00b9d684c4',
  };

  it('keeps every published version unchanged', async () => {
    const hashes = Object.fromEntries(
      await Promise.all(
        scenarioLibrary.map(
          async (item) => [`${item.id}@${String(item.version)}`, await resultHash(item)] as const,
        ),
      ),
    );
    expect(hashes).toEqual(pins);
  });

  it('matches the totals that CMS publishes', () => {
    const total = (id: string) =>
      findScenario(id)?.events.reduce((sum, item) => sum + item.allowedAmount, 0n);
    expect(total('cms-having-a-baby')).toBe(usd('12686.85'));
    expect(total('cms-simple-fracture')).toBe(usd('2800.17'));
    // CMS adds unrounded amounts to $5,601.10. Rounding each of 97 services first adds three cents.
    expect(total('cms-managing-diabetes')).toBe(usd('5601.13'));
  });

  it('labels each scenario and gives each amount a provenance', () => {
    for (const item of scenarioLibrary) {
      expect(['CMS coverage example', 'Synthetic BenefitIQ assumption']).toContain(item.label);
      for (const entry of item.events) {
        expect(entry.provenance.reference).not.toBe('');
        expect(entry.network).toBe('IN_TIER_1');
      }
    }
    expect(findScenario('low-use', 1)?.version).toBe(1);
    expect(findScenario('low-use', 2)).toBeUndefined();
    expect(findScenario('no-use')?.events).toEqual([]);
  });

  it('records a source for every service mapping', () => {
    for (const { source } of Object.values(serviceMappings))
      expect(source).toMatch(/CMS|ASSUMPTION/);
  });
});

describe('availability', () => {
  const variant = plan([]);
  const base = {
    snapshot: snapshot(variant),
    countyFips: '99001',
    variantId: variant.variantId,
    household: household(),
    scenario: scenario('none'),
  };
  const reason = (input: Partial<typeof base>) => {
    const result = evaluate({ ...base, ...input });
    if (result.status !== 'EVALUATED') throw new Error('Expected an evaluation');
    const amount = result.totalHouseholdExpenditure;
    return amount.state === 'KNOWN' ? 'KNOWN' : `${amount.state} ${amount.gaps[0]?.reason ?? ''}`;
  };

  it('reports a plan or county outside the snapshot as unsupported', () => {
    expect(reason({})).toBe('KNOWN');
    expect(reason({ countyFips: '99999' })).toBe('UNSUPPORTED COUNTY_NOT_IN_SNAPSHOT');
    expect(reason({ variantId: '99999ZZ0010001-01' })).toBe(
      'UNSUPPORTED PLAN_NOT_OFFERED_IN_COUNTY',
    );
  });

  it.each([
    ['PARTIAL_COUNTY', { partialCounty: true }],
    ['FAMILY_TIER_RATING', { rates: [rate('Family Option', '900.00')] }],
    ['RATE_NOT_FILED', { rates: [rate('21', '400.00')] }],
    ['RATE_NOT_IN_EFFECT', { rates: [{ ...rate('40', '500.00'), effectiveOn: '2027-04-01' }] }],
    [
      'RATE_NOT_IN_EFFECT',
      { rates: [{ ...rate('40', '500.00'), effectiveOn: '2026-01-01', expiresOn: '2026-12-31' }] },
    ],
    ['RATE_NOT_IN_EFFECT', { rates: [rate('40', '600.00', true)] }],
  ] satisfies [string, Partial<PlanVariant>][])(
    'keeps care costs but no premium when the rate is unusable: %s',
    (expected, extra) => {
      const result = run(plan([], extra), scenario('none'));
      expect(result.premium).toMatchObject({ state: 'UNSUPPORTED', gaps: [{ reason: expected }] });
      expect(result.totalHouseholdExpenditure).toMatchObject({ state: 'PARTIAL', knownCents: 0n });
      expect(result.worstCase?.bound.state).toBe('UNKNOWN');
    },
  );

  it('accepts a rate on its first and last day', () => {
    const only = (day: string) => ({
      rates: [{ ...rate('40', '500.00'), effectiveOn: day, expiresOn: day }],
    });
    expect(run(plan([], only('2027-01-01')), scenario('none')).premium.state).toBe('KNOWN');
  });

  it('counts a spouse and policyholder under 21 outside the child limit', () => {
    const result = run(
      plan([]),
      scenario('none'),
      household([
        member('ana', 'SELF', '2006-06-15'),
        member('ben', 'SPOUSE', '2006-06-15', true),
        ...['a', 'b', 'c'].map((id) => member(id, 'CHILD', '2025-01-01')),
        member('d', 'CHILD', '2025-01-01'),
        member('grown', 'CHILD', '2005-06-15'),
      ]),
    );
    if (result.premium.state !== 'KNOWN') throw new Error('Expected a known premium');
    expect(result.premium.members.map((item) => [item.memberId, item.countedReason])).toEqual([
      ['ana', 'POLICYHOLDER_OR_SPOUSE_UNDER_21'],
      ['ben', 'POLICYHOLDER_OR_SPOUSE_UNDER_21'],
      ['a', 'ONE_OF_THREE_OLDEST_CHILDREN_UNDER_21'],
      ['b', 'ONE_OF_THREE_OLDEST_CHILDREN_UNDER_21'],
      ['c', 'ONE_OF_THREE_OLDEST_CHILDREN_UNDER_21'],
      ['d', 'BEYOND_THREE_OLDEST_CHILDREN_UNDER_21'],
      ['grown', 'ADULT'],
    ]);
    expect(result.premium.grossMonthly).toBe(usd('1600.00'));
  });

  it('uses the base rate when the plan has no tobacco rate', () => {
    const smoker = household([{ ...adult, usesTobacco: true }]);
    const result = run(plan([], { rates: [rate('40', '500.00')] }), scenario('none'), smoker);
    expect(result.premium).toMatchObject({
      grossMonthly: usd('500'),
      members: [{ rateReason: 'PLAN_HAS_NO_TOBACCO_RATE' }],
    });
  });
});

describe('services without a known cost', () => {
  const outcome = (variant: PlanVariant, care: ReturnType<typeof event>) => {
    const line = run(variant, scenario('care', care)).care?.lines[0];
    return line?.result.state === 'KNOWN'
      ? 'KNOWN'
      : `${line?.result.state ?? ''} ${line?.result.reason ?? ''}`;
  };
  const visit = event('PRIMARY_CARE_VISIT', '100');
  const copay = benefit(names.primaryCare, '$30.00', 'Not Applicable');

  it('gives an explicit reason', () => {
    expect(outcome(plan([]), visit)).toBe('UNKNOWN BENEFIT_NOT_FILED');
    expect(outcome(plan([{ ...copay, terms: null }]), visit)).toBe('UNKNOWN BENEFIT_NOT_FILED');
    expect(outcome(plan([copay], { modifiers: null }), visit)).toBe('UNKNOWN MODIFIERS_NOT_LOADED');
    expect(outcome(plan([copay], { limits: [] }), visit)).toBe('UNKNOWN LIMIT_NOT_FILED');
    expect(outcome(plan([{ ...copay, excludedFromMoop: null }]), visit)).toBe(
      'UNKNOWN MOOP_TREATMENT_NOT_FILED',
    );
    expect(
      outcome(plan([copay], { modifiers: { ...noModifiers, primaryCareCopayVisits: 3 } }), visit),
    ).toBe('UNSUPPORTED PRIMARY_CARE_COPAY_VISITS_NOT_MODELED');
    expect(outcome(plan([copay]), { ...visit, service: 'UNLISTED' as never })).toBe(
      'UNKNOWN SERVICE_NOT_MAPPED',
    );
    expect(outcome(plan([copay]), { ...visit, network: 'IN_TIER_2' })).toBe(
      'UNSUPPORTED NETWORK_NOT_MODELED',
    );
  });

  it('handles plan-level drug and inpatient fields', () => {
    const drug = event('SPECIALTY_DRUG', '2500');
    const coinsurance = benefit(names.specialty, 'Not Applicable', '40.00%');
    const capped = { ...noModifiers, specialtyDrugMaximum: usd('150') };
    expect(outcome(plan([coinsurance]), drug)).toBe('KNOWN');
    expect(outcome(plan([coinsurance], { modifiers: null }), drug)).toBe(
      'UNKNOWN MODIFIERS_NOT_LOADED',
    );
    expect(outcome(plan([coinsurance], { modifiers: capped }), drug)).toBe(
      'UNSUPPORTED SPECIALTY_DRUG_MAXIMUM_NOT_MODELED',
    );
    const flat = benefit(names.specialty, '$100.00', 'Not Applicable');
    expect(outcome(plan([flat], { modifiers: capped }), drug)).toBe('KNOWN');
    const stay = event('INPATIENT_STAY', '9000', { units: 2 });
    const daily = benefit(names.inpatient, '$300.00 Copay per Day', 'Not Applicable');
    expect(outcome(plan([daily], { modifiers: null }), stay)).toBe('UNKNOWN MODIFIERS_NOT_LOADED');
  });

  const limited = (quantity: string, unit: string, name: string = names.therapy) =>
    plan([benefit(name, '$30.00', 'Not Applicable', { quantityLimit: { quantity, unit } })]);
  const therapy = (units: number) => event('PHYSICAL_THERAPY', '1000', { units });
  const lines = (variant: PlanVariant, ...care: ReturnType<typeof event>[]) =>
    run(variant, scenario('care', ...care)).care?.lines.map(({ coverage, result }) =>
      result.state === 'KNOWN' ? coverage : result.reason,
    );

  it('applies quantity limits only where the file defines them', () => {
    expect(lines(limited('2.0', 'Visit(s) per Benefit Period'), therapy(3))).toEqual([
      'COVERED',
      'COVERED',
      'QUANTITY_LIMIT_NOT_MODELED',
    ]);
    expect(lines(limited('1', 'Visit(s) per 3 Years'), therapy(2))).toEqual([
      'COVERED',
      'QUANTITY_LIMIT_EXCEEDED',
    ]);
    expect(lines(limited('3000.0', 'Dollars per Year'), therapy(1))).toEqual([
      'QUANTITY_LIMIT_NOT_MODELED',
    ]);
    expect(lines(limited('2.5', 'Visit(s) per Year'), therapy(1))).toEqual([
      'QUANTITY_LIMIT_NOT_MODELED',
    ]);
    expect(
      lines(
        limited('1.0', 'Item(s) per Year', names.equipment),
        event('DURABLE_MEDICAL_EQUIPMENT', '100', { units: 2 }),
      ),
    ).toEqual(['COVERED', 'QUANTITY_LIMIT_NOT_MODELED']);
  });

  it('does not guess how much use a visit in another network left', () => {
    const elsewhere = { ...therapy(1), network: 'OUT_OF_NETWORK' as const };
    expect(lines(limited('2.0', 'Visit(s) per Year'), elsewhere, therapy(1))).toEqual([
      'NETWORK_NOT_MODELED',
      'PRIOR_USE_UNCERTAIN',
    ]);
    const free = plan([copay], { modifiers: { ...noModifiers, freePrimaryCareVisits: 1 } });
    expect(lines(free, { ...visit, network: 'OUT_OF_NETWORK' }, visit)).toEqual([
      'NETWORK_NOT_MODELED',
      'PRIOR_USE_UNCERTAIN',
    ]);
    expect(lines(plan([copay]), { ...visit, network: 'OUT_OF_NETWORK' }, visit)).toEqual([
      'NETWORK_NOT_MODELED',
      'COVERED',
    ]);
  });

  it('keeps a shared family limit uncertain when one person reaches it in parts', () => {
    const variant = plan(
      [
        benefit(names.primaryCare, '$50.00', '20.00%'),
        benefit(names.specialist, 'Not Applicable', 'No Charge after deductible'),
        benefit(names.laboratory, 'Not Applicable', '50.00%'),
      ],
      {
        limits: [
          limit('DEDUCTIBLE', 'FAMILY_PER_PERSON', '900'),
          limit('DEDUCTIBLE', 'FAMILY_PER_GROUP', '1800'),
          limit('MOOP', 'FAMILY_PER_PERSON', '500'),
          limit('MOOP', 'FAMILY_PER_GROUP', '600'),
        ],
      },
    );
    const people = household([adult, member('ben', 'SPOUSE', '1986-06-15')]);
    const result = run(
      variant,
      scenario(
        'care',
        event('PRIMARY_CARE_VISIT', '200'),
        event('SPECIALIST_VISIT', '680', { memberId: 'ben', units: 4 }),
        event('LABORATORY', '50'),
      ),
      people,
    );
    // If the first visit cost nothing, the last service costs $25. If it cost $200, it is free.
    expect(result.care?.lines.at(-1)?.result).toEqual({
      state: 'UNKNOWN',
      reason: 'ACCUMULATOR_UNCERTAIN',
    });
  });

  it('measures a limit per stay against each stay, and splits a long one by day', () => {
    const variant = limited('30.0', 'Days per Stay', names.inpatient);
    const result = run(
      variant,
      scenario(
        'care',
        event('INPATIENT_STAY', '3000', { units: 30 }),
        event('INPATIENT_STAY', '4000', { units: 40 }),
      ),
    );
    expect(result.care?.lines.map((line) => line.coverage)).toEqual([
      'COVERED',
      'QUANTITY_LIMIT_EXCEEDED',
    ]);
    expect(knownCents(result.care?.nonCoveredSpending ?? { state: 'UNKNOWN', gaps: [] })).toBe(
      usd('1000'),
    );
    expect(result.assumptions).toContain('QUANTITY_LIMIT_SPLIT');
  });

  it('lists the assumptions a result relies on', () => {
    const result = run(plan([copay]), scenario('care', visit));
    expect(result.assumptions).toEqual([
      'AGE_ON_EFFECTIVE_DATE',
      'ONE_PERSON_USES_INDIVIDUAL_LIMITS',
      'PREMIUM_MONTHS',
    ]);
    for (const id of result.assumptions) expect(assumptions[id].basis).not.toBe('');
  });

  it('shares a copay across an encounter until it is used up', () => {
    const result = run(
      plan([benefit(names.emergency, '$500.00', 'Not Applicable')]),
      scenario(
        'care',
        event('EMERGENCY_ROOM', '350', { encounterId: 'x' }),
        event('EMERGENCY_ROOM', '300', { encounterId: 'x' }),
        event('EMERGENCY_ROOM', '300', { encounterId: 'y' }),
      ),
    );
    expect(
      result.care?.lines.map((line) => (line.result.state === 'KNOWN' ? line.result.copay : null)),
    ).toEqual([usd('350'), usd('150'), usd('300')]);
  });

  it('flags free text that it does not read', () => {
    const result = run(plan([{ ...copay, hasExplanation: true }]), scenario('care', visit));
    expect(result.care?.lines[0]?.hasUnreadExplanation).toBe(true);
  });
});

describe('validation', () => {
  const problems = (people: Partial<Household>, events: Partial<CareEvent>[] = []) => {
    const care: Scenario = {
      ...scenario('care'),
      events: events.map((extra, index) => ({
        ...event('LABORATORY', '10'),
        id: `e${String(index)}`,
        order: index,
        ...extra,
      })),
    };
    const result = evaluate({
      snapshot: snapshot(plan([])),
      countyFips: '99001',
      variantId: plan([]).variantId,
      household: { ...household(), ...people },
      scenario: care,
    });
    return result.status === 'INVALID'
      ? result.problems.map((item) => `${item.path} ${item.message}`)
      : [];
  };

  it.each([
    [{ coverageEffectiveOn: '2027-02-30' }, 'coverageEffectiveOn must be a real date'],
    [{ coverageEffectiveOn: '2027-01-15' }, 'must be the first day of a month in the plan year'],
    [{ coverageEffectiveOn: '2028-01-01' }, 'must be the first day of a month in the plan year'],
    [{ members: [] }, 'members must list 1 to 20 people'],
    [{ members: [adult, adult] }, 'members must have unique ids'],
    [{ members: [{ ...adult, id: 'FAMILY' }] }, 'cannot use an empty id or FAMILY'],
    [{ members: [{ ...adult, relationship: 'CHILD' }] }, 'must have exactly one policyholder'],
    [
      {
        members: [adult, member('b', 'SPOUSE', '1990-01-01'), member('c', 'SPOUSE', '1990-01-01')],
      },
      'can have only one spouse',
    ],
    [{ members: [{ ...adult, dateOfBirth: '2027-02-01' }] }, 'gives an impossible age'],
    [{ members: [{ ...adult, dateOfBirth: '1890-01-01' }] }, 'gives an impossible age'],
    [{ members: [{ ...adult, dateOfBirth: '1/2/1990' }] }, 'must be a real date'],
    [{ monthlyContribution: -1n as never }, 'monthlyContribution is out of range'],
  ] satisfies [Partial<Household>, string][])(
    'rejects an impossible household: %o',
    (people, text) => {
      expect(problems(people).join('\n')).toContain(text);
    },
  );

  it.each([
    [{ units: 0 }, 'units must be an integer from 1 to 366'],
    [{ units: 1.5 }, 'units must be an integer from 1 to 366'],
    [{ units: 367 }, 'units must be an integer from 1 to 366'],
    [{ order: 0.5 }, 'order must be an integer'],
    [{ allowedAmount: -5n as never }, 'allowedAmount is out of range'],
    [{ allowedAmount: (10n ** 9n + 1n) as never }, 'allowedAmount is out of range'],
    [{ allowedAmount: 5 as never }, 'allowedAmount is out of range'],
  ] satisfies [Partial<CareEvent>, string][])('rejects an impossible event: %o', (extra, text) => {
    expect(problems({}, [extra]).join('\n')).toContain(text);
  });

  it('rejects duplicate and excessive events', () => {
    expect(problems({}, [{ id: 'x' }, { id: 'x' }])).toEqual([
      'scenario.care.events must have unique ids',
    ]);
    expect(
      problems(
        {},
        Array.from({ length: 2_001 }, () => ({})),
      ),
    ).toEqual(['scenario.care.events cannot exceed 2000']);
  });
});

describe('comparison', () => {
  const variants = [
    plan([], { variantId: '90001ZZ0010001-01' }),
    plan([], { variantId: '90002ZZ0010001-01' }),
    plan([], { variantId: '90003ZZ0010001-01', rates: [] }),
  ];
  const input = {
    snapshot: snapshot(...variants),
    household: household(),
    scenarios: [scenario('none'), scenario('care', event('LABORATORY', '10'))],
  };
  const result = compare(input);
  if (result.status !== 'COMPARED') throw new Error('Expected a comparison');

  it('gives equal totals the same rank and lists the rest with reasons', () => {
    expect(result.scenarios[0]?.ranked.map((item) => item.rank)).toEqual([1, 1]);
    expect(result.scenarios[0]?.unranked).toMatchObject([
      { variantId: '90003ZZ0010001-01', state: 'PARTIAL', gaps: [{ reason: 'RATE_NOT_FILED' }] },
    ]);
    expect(result.scenarios[1]?.ranked).toEqual([]);
    expect(result.reversals).toEqual([]);
    expect(result.worstCases).toHaveLength(3);
  });

  it('limits the comparison to requested plans and rejects unknown ones', () => {
    const [first] = variants;
    const one = compare({ ...input, variantIds: [first?.variantId ?? ''] });
    expect(one.status === 'COMPARED' && one.scenarios[0]?.ranked).toHaveLength(1);
    expect(compare({ ...input, variantIds: ['nope'] })).toEqual({
      status: 'INVALID',
      problems: [{ path: 'variantIds', message: 'nope is not offered here' }],
    });
  });

  it('has no best-plan score, blend or recommendation anywhere', () => {
    const banned = /best|score|recommend|weight|overall|winner|blend|suggest|average/i;
    const keysOf = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.flatMap(keysOf)
        : typeof value === 'object' && value !== null
          ? Object.entries(value).flatMap(([key, item]) => [key, ...keysOf(item)])
          : [];
    expect(Object.keys(api).filter((name) => banned.test(name))).toEqual([]);
    expect([...new Set(keysOf(result))].filter((name) => banned.test(name))).toEqual([]);
    expect(Object.keys(result).sort()).toEqual([
      'reversals',
      'scenarios',
      'sensitivity',
      'status',
      'worstCases',
    ]);
    // Every order names exactly one scenario, so no output spans several.
    for (const { stamp } of [...result.scenarios, ...result.sensitivity])
      expect(stamp.scenarioId).not.toBeNull();
    const declared = sources.flatMap(({ text }) =>
      [...text.matchAll(/export (?:const|function|interface|type) (\w+)/g)].map(([, name]) => name),
    );
    expect(declared.filter((name) => banned.test(name ?? ''))).toEqual([]);
  });
});
