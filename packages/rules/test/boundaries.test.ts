import { rational } from '@benefitiq/domain';
import { describe, expect, it } from 'vitest';
import { total } from '../src/amount.ts';
import { parseDate } from '../src/dates.ts';
import {
  allocate,
  cents,
  compare,
  evaluate,
  type AssumptionId,
  type CareEvent,
  type Gap,
  type Household,
  type PlanVariant,
  type Scenario,
} from '../src/index.ts';
import { validateEvents } from '../src/validate.ts';
import {
  adult,
  benefit,
  event,
  household,
  member,
  names,
  noModifiers,
  numbered,
  plan,
  rate,
  scenario,
  snapshot,
  standardOnly,
  usd,
} from './support/fixtures.ts';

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

describe('dates', () => {
  it.each([
    '2024-02-29',
    '2000-02-29',
    '2027-02-28',
    '2027-01-31',
    '2027-04-30',
    '2027-12-31',
    '0001-01-01',
  ])('accepts %s', (text) => {
    const [year, month, day] = text.split('-').map(Number);
    expect(parseDate(text)).toEqual({ year, month, day });
  });

  it.each([
    '2027-02-29',
    '1900-02-29',
    '2024-02-30',
    '2027-04-31',
    '2027-06-31',
    '2027-09-31',
    '2027-11-31',
    '2027-01-32',
    '2027-00-10',
    '2027-13-10',
    '2027-05-00',
    '0000-05-10',
    'x2027-05-10',
    '2027-05-10x',
  ])('refuses %s', (text) => {
    expect(parseDate(text)).toBeNull();
  });
});

describe('totals of amounts', () => {
  const gap = (state: Gap['state'], component: string): Gap => ({
    component,
    state,
    reason: 'BENEFIT_NOT_FILED',
  });

  it('keep the known part of a partial amount', () => {
    expect(
      total([
        { state: 'PARTIAL', knownCents: usd('5'), gaps: [gap('UNKNOWN', 'a')] },
        { state: 'KNOWN', cents: usd('2') },
      ]),
    ).toEqual({ state: 'PARTIAL', knownCents: usd('7'), gaps: [gap('UNKNOWN', 'a')] });
  });

  it('are unsupported only when every gap is', () => {
    const unsupported = { state: 'UNSUPPORTED', gaps: [gap('UNSUPPORTED', 'a')] } as const;
    const unknown = { state: 'UNKNOWN', gaps: [gap('UNKNOWN', 'b')] } as const;
    expect(total([unsupported]).state).toBe('UNSUPPORTED');
    expect(total([unsupported, unknown]).state).toBe('UNKNOWN');
  });
});

describe('input limits', () => {
  const status = (people: Partial<Household>, events: Partial<CareEvent>[] = []) =>
    evaluate({
      snapshot: snapshot(plan([])),
      countyFips: '99001',
      variantId: plan([]).variantId,
      household: { ...household(), ...people },
      scenario: {
        ...scenario('care'),
        events: numbered([event('LABORATORY', '10')]).flatMap((base) =>
          events.map((extra, index) => ({ ...base, id: `e${String(index)}`, ...extra })),
        ),
      },
    }).status;
  const people = (count: number) => [
    adult,
    ...Array.from({ length: count - 1 }, (_, index) =>
      member(`c${String(index)}`, 'CHILD', '2020-01-01'),
    ),
  ];

  it('accept the largest and smallest allowed values', () => {
    expect(status({ members: people(20) })).toBe('EVALUATED');
    expect(status({ members: [{ ...adult, dateOfBirth: '1897-01-01' }] })).toBe('EVALUATED');
    expect(status({ members: [adult, member('new', 'CHILD', '2027-01-01')] })).toBe('EVALUATED');
    expect(status({ monthlyContribution: cents(0n) })).toBe('EVALUATED');
    expect(status({ monthlyContribution: cents(10n ** 9n) })).toBe('EVALUATED');
    expect(status({}, [{ units: 366 }, { allowedAmount: cents(0n) }])).toBe('EVALUATED');
    expect(
      status(
        {},
        Array.from({ length: 2_000 }, () => ({})),
      ),
    ).toBe('EVALUATED');
  });

  it('refuse the next value', () => {
    expect(status({ members: people(21) })).toBe('INVALID');
    expect(status({ members: [{ ...adult, dateOfBirth: '1896-01-01' }] })).toBe('INVALID');
    expect(status({ members: [adult, member('', 'CHILD', '2020-01-01')] })).toBe('INVALID');
    expect(status({ members: [adult, member('FAMILY', 'CHILD', '2020-01-01')] })).toBe('INVALID');
  });
});

it('refuses an event for someone outside the household', () => {
  const [visit] = numbered([event('LABORATORY', '10', { memberId: 'stranger' })]);
  if (!visit) throw new Error('Expected an event');
  expect(validateEvents([visit], household())).toEqual([
    { path: 'events.0.memberId', message: 'is not in the household' },
  ]);
});

describe('premium edges', () => {
  it('rates each edge of an age band', () => {
    const band = (dateOfBirth: string) => {
      const { premium } = run(
        plan([], {
          rates: [rate('0-14', '1'), rate('15', '2'), rate('63', '3'), rate('64 and over', '4')],
        }),
        scenario('none'),
        household([{ ...adult, dateOfBirth }]),
      );
      return premium.state === 'KNOWN' ? premium.members[0]?.ageBand : premium.state;
    };
    expect(band('2012-01-01')).toBe('15');
    expect(band('2012-01-02')).toBe('0-14');
    expect(band('1963-01-01')).toBe('64 and over');
    expect(band('1963-01-02')).toBe('63');
  });

  it('applies the tobacco rate from the 21st birthday', () => {
    const variant = plan([], {
      rates: [
        rate('20', '300'),
        rate('20', '360', true),
        rate('21', '400'),
        rate('21', '480', true),
      ],
    });
    const reason = (dateOfBirth: string) => {
      const smoker = household([{ ...adult, dateOfBirth, usesTobacco: true }]);
      const { premium } = run(variant, scenario('none'), smoker);
      return premium.state === 'KNOWN' ? premium.members[0]?.rateReason : premium.state;
    };
    expect(reason('2006-01-01')).toBe('TOBACCO_RATE');
    expect(reason('2006-01-02')).toBe('BELOW_LEGAL_TOBACCO_AGE');
  });

  it('counts the oldest children wherever they are listed, and breaks ties by id', () => {
    const counted = (children: readonly (readonly [string, string])[]) => {
      const { premium } = run(
        plan([]),
        scenario('none'),
        household([adult, ...children.map(([id, born]) => member(id, 'CHILD', born))]),
      );
      if (premium.state !== 'KNOWN') throw new Error('Expected a known premium');
      return premium.members.filter((item) => !item.counted).map((item) => item.memberId);
    };
    const same = '2020-01-01';
    expect(
      counted([
        ['d', same],
        ['c', same],
        ['b', same],
        ['a', same],
      ]),
    ).toEqual(['d']);
    expect(
      counted([
        ['d', '2020-01-01'],
        ['a', '2023-01-01'],
        ['c', '2021-01-01'],
        ['b', '2022-01-01'],
      ]),
    ).toEqual(['a']);
    expect(
      counted([
        ['a', '2023-01-01'],
        ['b', '2022-01-01'],
        ['c', '2021-01-01'],
        ['d', '2020-01-01'],
      ]),
    ).toEqual(['a']);
  });
});

describe('recorded assumptions', () => {
  const on = (
    variant: PlanVariant,
    care: readonly Omit<CareEvent, 'id' | 'order'>[] = [],
    people: Household = household(),
  ) => new Set<AssumptionId>(run(variant, scenario('care', ...care), people).assumptions);
  const visit = event('PRIMARY_CARE_VISIT', '100');
  const stay = event('INPATIENT_STAY', '900', { units: 3 });
  const withCopay = (copay: string, extra = {}) =>
    plan([benefit(names.primaryCare, copay, 'Not Applicable', extra)]);
  const daily = (inpatientCopayMaximumDays: number) =>
    plan([benefit(names.inpatient, '$300.00 Copay per Day', 'Not Applicable')], {
      modifiers: { ...noModifiers, inpatientCopayMaximumDays },
    });

  it('depend on who is covered', () => {
    const born = (dateOfBirth: string, usesTobacco = false) =>
      on(plan([]), [], household([{ ...adult, dateOfBirth, usesTobacco }]));
    expect(born('1984-02-29')).toContain('LEAP_DAY_BIRTHDAY');
    expect(born('1984-02-28')).not.toContain('LEAP_DAY_BIRTHDAY');
    expect(born('1984-03-29')).not.toContain('LEAP_DAY_BIRTHDAY');
    expect(born('1986-06-15', true)).toContain('TOBACCO_LEGAL_AGE');
    expect(born('1986-06-15')).not.toContain('TOBACCO_LEGAL_AGE');
    expect(born('2006-01-01')).not.toContain('CHILD_LIMIT_RELATIONSHIP');
    const family = household([adult, member('kid', 'CHILD', '2020-01-01')]);
    expect(on(plan([]), [], family)).toContain('CHILD_LIMIT_RELATIONSHIP');
  });

  it('depend on the form of cost sharing', () => {
    expect(on(withCopay('$30.00 Copay after deductible'), [visit])).toContain(
      'DEDUCTIBLE_THEN_COPAY',
    );
    expect(on(withCopay('$30.00 Copay with deductible'), [visit])).toContain(
      'COPAY_NOT_IN_DEDUCTIBLE',
    );
    const flat = on(withCopay('$30.00'), [visit]);
    for (const id of [
      'DEDUCTIBLE_THEN_COPAY',
      'COPAY_NOT_IN_DEDUCTIBLE',
      'COINSURANCE_ROUNDING',
      'EXCLUDED_BENEFIT_DEDUCTIBLE',
      'LIMIT_REACHED_MID_SERVICE',
      'QUANTITY_LIMIT_USE',
      'FREE_VISITS_PER_MEMBER',
    ] as const)
      expect(flat).not.toContain(id);
    const coinsurance = plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]);
    expect(on(coinsurance, [event('LABORATORY', '50')])).toContain('COINSURANCE_ROUNDING');
  });

  it('depend on exclusions and limits', () => {
    const excluded = { excludedFromMoop: true };
    expect(on(withCopay('$30.00 Copay after deductible', excluded), [visit])).toContain(
      'EXCLUDED_BENEFIT_DEDUCTIBLE',
    );
    expect(on(withCopay('$30.00', excluded), [visit])).not.toContain('EXCLUDED_BENEFIT_DEDUCTIBLE');
    const reached = plan([benefit(names.inpatient, 'Not Applicable', '50.00%')]);
    expect(on(reached, [event('INPATIENT_STAY', '9000')])).toContain('LIMIT_REACHED_MID_SERVICE');
    expect(on(reached, [event('INPATIENT_STAY', '900')])).not.toContain(
      'LIMIT_REACHED_MID_SERVICE',
    );
    const afterMaximum = (excludedFromMoop: boolean, copay: string) =>
      run(
        plan([benefit(names.specialist, copay, 'Not Applicable', { excludedFromMoop })], {
          limits: plan([]).limits.map((item) =>
            item.limitType === 'MOOP' ? { ...item, cents: usd('0') } : item,
          ),
        }),
        scenario('care', event('SPECIALIST_VISIT', '100')),
      ).assumptions;
    // Nothing is left to limit when the service costs nothing or does not count.
    expect(afterMaximum(false, '$30.00')).not.toContain('LIMIT_REACHED_MID_SERVICE');
    expect(afterMaximum(true, '$30.00')).not.toContain('LIMIT_REACHED_MID_SERVICE');
    const limited = { quantityLimit: { quantity: '5', unit: 'Visit(s) per Year' } };
    const within = on(withCopay('$30.00', limited), [visit]);
    expect(within).toContain('QUANTITY_LIMIT_USE');
    expect(within).not.toContain('QUANTITY_LIMIT_SPLIT');
  });

  it('depend on plan-level fields', () => {
    const free = plan([benefit(names.primaryCare, '$30.00', 'Not Applicable')], {
      modifiers: { ...noModifiers, freePrimaryCareVisits: 1 },
    });
    expect(on(free, [visit])).toContain('FREE_VISITS_PER_MEMBER');
    expect(on(daily(2), [stay])).toContain('INPATIENT_DAY_MAXIMUM_SCOPE');
    expect(on(daily(0), [stay])).not.toContain('INPATIENT_DAY_MAXIMUM_SCOPE');
  });
});

describe('cost-sharing edges', () => {
  it('gives a scenario to the policyholder, wherever they are listed', () => {
    const people = household([member('kid', 'CHILD', '2020-01-01'), adult]);
    const variant = plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]);
    const { care } = run(variant, scenario('care', event('LABORATORY', '50')), people);
    expect(care?.lines[0]?.memberId).toBe('ana');
  });

  it('counts nothing toward the maximum when a visit is free', () => {
    const variant = plan(
      [benefit(names.primaryCare, '$30.00', 'Not Applicable', { excludedFromMoop: true })],
      { modifiers: { ...noModifiers, freePrimaryCareVisits: 1 } },
    );
    const { care } = run(
      variant,
      scenario('care', event('PRIMARY_CARE_VISIT', '100', { units: 2 })),
    );
    expect(care?.lines.map((line) => line.id)).toEqual(['e1#1', 'e1#2']);
    expect(care?.lines.map((line) => line.result)).toMatchObject([
      { copay: 0n, planPayment: usd('50') },
      { copay: usd('30'), nonQualifying: usd('30'), qualifying: 0n },
    ]);
  });

  it('applies the free visits of primary care to no other benefit', () => {
    const variant = plan([benefit(names.specialist, '$30.00', 'Not Applicable')], {
      modifiers: { ...noModifiers, freePrimaryCareVisits: 3 },
    });
    const elsewhere = event('SPECIALIST_VISIT', '100', { network: 'OUT_OF_NETWORK' });
    const { care } = run(variant, scenario('care', elsewhere, event('SPECIALIST_VISIT', '100')));
    expect(care?.lines[1]?.result).toMatchObject({ state: 'KNOWN', copay: usd('30') });
  });

  it('needs both family limits before it prices a service', () => {
    const variant = plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]);
    const people = household([adult, member('ben', 'SPOUSE', '1986-06-15')]);
    const without = (coverage: string) => ({
      ...variant,
      limits: variant.limits.filter((item) => item.coverage !== coverage),
    });
    for (const coverage of ['FAMILY_PER_PERSON', 'FAMILY_PER_GROUP'])
      expect(
        run(without(coverage), scenario('care', event('LABORATORY', '50')), people).care?.lines[0]
          ?.result,
      ).toEqual({ state: 'UNKNOWN', reason: 'LIMIT_NOT_FILED' });
  });

  it('orders services with the same order by id', () => {
    const base = numbered([event('LABORATORY', '900'), event('LABORATORY', '400')]);
    const care = {
      ...scenario('care'),
      events: base.map((item, index) => ({ ...item, order: 1, id: index === 0 ? 'b' : 'a' })),
    };
    const variant = plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]);
    expect(run(variant, care).care?.lines.map((line) => line.id)).toEqual(['a', 'b']);
  });
});

describe('services that cannot be priced', () => {
  const lineOf = (variant: PlanVariant, ...care: readonly Omit<CareEvent, 'id' | 'order'>[]) =>
    run(variant, scenario('care', ...care)).care?.lines.at(-1);
  const visit = event('SPECIALIST_VISIT', '100');
  const filed = benefit(names.specialist, '$30.00', 'Not Applicable');
  const away = { network: 'OUT_OF_NETWORK' } as const;

  it('say whether the plan covers them', () => {
    expect(lineOf(plan([]), { ...visit, service: 'UNLISTED' as never })).toMatchObject({
      benefit: null,
      coverage: 'UNKNOWN',
      result: { state: 'UNKNOWN', reason: 'SERVICE_NOT_MAPPED' },
    });
    expect(lineOf(plan([]), visit)).toMatchObject({
      benefit: names.specialist,
      coverage: 'UNKNOWN',
      result: { state: 'UNKNOWN', reason: 'BENEFIT_NOT_FILED' },
    });
    expect(lineOf(plan([filed]), { ...visit, ...away })?.coverage).toBe('COVERED');
    expect(lineOf(plan([{ ...filed, covered: false }]), { ...visit, ...away })?.coverage).toBe(
      'UNKNOWN',
    );
    expect(lineOf(plan([{ ...filed, covered: false }]), visit)).toMatchObject({
      coverage: 'NOT_COVERED',
      hasUnreadExplanation: false,
      result: { state: 'KNOWN', nonCovered: usd('100') },
    });
  });

  it('are unsupported when the file gives tier 1 no terms of its own', () => {
    const terms = { status: 'supported', value: { kind: 'noSeparateTier' } } as const;
    expect(lineOf(plan([{ ...filed, terms }]), visit)).toMatchObject({
      coverage: 'COVERED',
      result: { state: 'UNSUPPORTED', reason: 'UNRECOGNIZED_FORM' },
    });
  });

  it('leave the rest of a shared copay unknown when the first part of it is', () => {
    const variant = plan([
      filed,
      benefit(names.inpatient, '$500.00 Copay after deductible', 'Not Applicable'),
    ]);
    // The first visit may or may not have met the deductible, so the copay may or may not be due.
    const care = [
      event('SPECIALIST_VISIT', '2000', away),
      event('INPATIENT_STAY', '300', { encounterId: 'x' }),
      event('INPATIENT_STAY', '300', { encounterId: 'x' }),
    ];
    const { care: result, assumptions } = run(variant, scenario('care', ...care));
    expect(result?.lines.map((line) => line.result)).toEqual([
      { state: 'UNSUPPORTED', reason: 'NETWORK_NOT_MODELED' },
      { state: 'UNKNOWN', reason: 'ACCUMULATOR_UNCERTAIN' },
      { state: 'UNKNOWN', reason: 'ENCOUNTER_COPAY_UNCERTAIN' },
    ]);
    expect(assumptions).toContain('ENCOUNTER_COPAY_ONCE');
  });

  it('widen a range by what they could have added, and no more', () => {
    const variant = plan([
      filed,
      benefit(names.laboratory, 'Not Applicable', 'No Charge after deductible'),
    ]);
    const lines = run(
      variant,
      scenario(
        'care',
        { ...visit, ...away, allowedAmount: usd('900') },
        event('LABORATORY', '300'),
      ),
    ).care?.lines;
    const deductible = (index: number) => {
      const level = lines?.[index]?.accumulators.find((item) => item.limitType === 'DEDUCTIBLE');
      return [level?.atLeast, level?.atMost];
    };
    expect(deductible(0)).toEqual([0n, usd('900')]);
    // The laboratory adds between $100 and $300, so the total is between $300 and the limit.
    expect(lines?.[1]?.result).toEqual({ state: 'UNKNOWN', reason: 'ACCUMULATOR_UNCERTAIN' });
    expect(deductible(1)).toEqual([usd('300'), usd('1000')]);
  });

  it('widen the out-of-pocket range by the uncertain part of a deductible only', () => {
    const variant = plan([
      filed,
      benefit(names.laboratory, 'Not Applicable', 'No Charge after deductible'),
    ]);
    const care = scenario(
      'care',
      { ...visit, ...away, allowedAmount: usd('900') },
      event('LABORATORY', '300'),
    );
    const last = run(variant, care).care?.lines[1]?.accumulators;
    // The laboratory adds between $100 and $300 to what the first service may have added.
    expect(last?.find((level) => level.limitType === 'MOOP')).toMatchObject({
      atLeast: usd('100'),
      atMost: usd('1200'),
    });
  });

  it('take services of one position in the order of their ids', () => {
    const variant = plan([benefit(names.laboratory, 'Not Applicable', 'No Charge')]);
    const base = scenario('care', event('LABORATORY', '10'));
    const [first] = base.events;
    if (!first) throw new Error('Expected an event');
    const events = ['b', 'a', 'd', 'c'].map((id) => ({ ...first, id, order: 1 }));
    expect(run(variant, { ...base, events }).care?.lines.map((line) => line.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });

  it('count a limit per stay afresh for each stay, and read only whole limit texts', () => {
    const inpatient = (quantity: string, unit: string) =>
      plan([
        benefit(names.inpatient, '$30.00', 'Not Applicable', {
          quantityLimit: { quantity, unit },
        }),
      ]);
    const coverage = (variant: PlanVariant, units: number) =>
      run(
        variant,
        scenario(
          'care',
          event('INPATIENT_STAY', '900', { units }),
          event('INPATIENT_STAY', '900', { units }),
        ),
      ).care?.lines.map((line) =>
        line.result.state === 'KNOWN' ? line.coverage : line.result.reason,
      );
    for (const period of ['Stay', 'Admission'])
      expect(coverage(inpatient('3', `Days per ${period}`), 3)).toEqual(['COVERED', 'COVERED']);
    expect(coverage(inpatient('3', 'Days per Year'), 3)).toEqual([
      'COVERED',
      'QUANTITY_LIMIT_EXCEEDED',
    ]);
    const unread = ['COVERED', 'QUANTITY_LIMIT_NOT_MODELED'];
    for (const unit of ['Days per Any 2 Years', 'Days per 2 Years of Coverage'])
      expect(coverage(inpatient('3', unit), 3)).toEqual(unread);
    expect(coverage(inpatient('3', 'Up to Days per Year'), 1)).toEqual([
      'QUANTITY_LIMIT_NOT_MODELED',
      'QUANTITY_LIMIT_NOT_MODELED',
    ]);
  });

  it('do not lose quantity limits filed per exam or per admission', () => {
    const limited = (quantity: string, unit: string, name: string) =>
      plan([benefit(name, '$30.00', 'Not Applicable', { quantityLimit: { quantity, unit } })]);
    expect(
      run(
        limited('1.00', 'Exam(s) per Year', names.specialist),
        scenario('care', event('SPECIALIST_VISIT', '100', { units: 2 })),
      ).care?.lines.map((line) => line.coverage),
    ).toEqual(['COVERED', 'QUANTITY_LIMIT_EXCEEDED']);
    const stay = event('INPATIENT_STAY', '900', { units: 3 });
    const perAdmission = run(
      limited('3', 'Days per Admission', names.inpatient),
      scenario('care', stay, stay),
    );
    expect(perAdmission.care?.lines.map((line) => line.coverage)).toEqual(['COVERED', 'COVERED']);
    expect(perAdmission.assumptions).not.toContain('QUANTITY_LIMIT_SPLIT');
    const longer = run(
      limited('12', 'Visit(s) per 10 Years', names.specialist),
      scenario('care', event('SPECIALIST_VISIT', '1300', { units: 13 })),
    );
    expect(longer.care?.lines.at(-1)?.coverage).toBe('QUANTITY_LIMIT_EXCEEDED');
    expect(longer.assumptions).toContain('UNIT_SPLIT');
    expect(longer.assumptions).not.toContain('QUANTITY_LIMIT_SPLIT');
  });
});

describe('scaled prices', () => {
  const scaled = (numerator: bigint) => {
    const variant = plan([benefit(names.laboratory, 'Not Applicable', '50.00%')]);
    const result = evaluate({
      snapshot: snapshot(variant),
      countyFips: '99001',
      variantId: variant.variantId,
      household: household(),
      scenario: scenario('care', event('LABORATORY', '0.05')),
      allowedAmountMultiplier: rational(numerator, 2n),
    });
    if (result.status !== 'EVALUATED') throw new Error('Expected an evaluation');
    return result;
  };

  it('are rounded half up, and the rounding is recorded', () => {
    const result = scaled(1n);
    expect(result.care?.lines[0]?.allowedAmount).toBe(3n);
    expect(result.assumptions).toContain('MULTIPLIER_ROUNDING');
    expect(result.stamp.allowedAmountMultiplier).toBe('1/2');
  });

  it('are left alone by a multiplier of one', () => {
    const result = scaled(2n);
    expect(result.care?.lines[0]?.allowedAmount).toBe(5n);
    expect(result.assumptions).not.toContain('MULTIPLIER_ROUNDING');
  });
});

describe('plans that are not offered', () => {
  it('give the reason in the premium as well as the total', () => {
    const result = evaluate({
      snapshot: snapshot(plan([])),
      countyFips: '99001',
      variantId: 'other',
      household: household(),
      scenario: scenario('none'),
    });
    const gaps = [
      { component: 'plan', state: 'UNSUPPORTED', reason: 'PLAN_NOT_OFFERED_IN_COUNTY' },
    ];
    expect(result).toMatchObject({
      premium: { state: 'UNSUPPORTED', gaps },
      totalHouseholdExpenditure: { state: 'UNSUPPORTED', gaps },
      assumptions: [],
    });
  });
});

describe('comparison order', () => {
  const priced = (variantId: string, amount: string, copay: string) =>
    plan([benefit(names.laboratory, copay, 'Not Applicable')], {
      variantId,
      rates: [rate('40', amount)],
    });
  const ranked = (...variants: PlanVariant[]) => {
    const result = compare({
      snapshot: snapshot(...variants),
      household: household(),
      eligibility: standardOnly,
      scenarios: [scenario('none'), scenario('care', event('LABORATORY', '900'))],
    });
    if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
    return result;
  };

  it('lists equal totals by id, whatever order the plans arrive in', () => {
    const plans = ['c', 'a', 'b'].map((id) => priced(id, '100', '$10.00'));
    const [first] = ranked(...plans).scenarios;
    expect(first?.ranked.map((item) => [item.variantId, item.rank])).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 1],
    ]);
  });

  it('reports no reversal when a tie is broken in only one scenario', () => {
    expect(ranked(priced('a', '100', '$10.00'), priced('b', '100', '$20.00')).reversals).toEqual(
      [],
    );
  });

  it('reports no reversal when one plan always costs less', () => {
    const cheap = priced('b', '100', '$10.00');
    const dear = priced('a', '200', '$20.00');
    expect(ranked(cheap, dear).reversals).toEqual([]);
    expect(ranked({ ...cheap, variantId: 'a' }, { ...dear, variantId: 'b' }).reversals).toEqual([]);
  });

  it('ignores a scenario in which either plan has no known total', () => {
    const unpriced = (variantId: string, amount: string) =>
      plan([], { variantId, rates: [rate('40', amount)] });
    for (const [first, second] of [
      [unpriced('a', '100'), priced('b', '110', '$0.00')],
      [unpriced('a', '110'), priced('b', '100', '$0.00')],
      [priced('a', '110', '$0.00'), unpriced('b', '100')],
      [priced('a', '100', '$0.00'), unpriced('b', '110')],
    ] as const)
      expect(ranked(first, second).reversals).toEqual([]);
  });

  it('names reversed plans in id order with the scenarios that favor each', () => {
    expect(ranked(priced('b', '100', '$500.00'), priced('a', '110', '$0.00')).reversals).toEqual([
      { variants: ['a', 'b'], firstCostsLessIn: ['care'], secondCostsLessIn: ['none'] },
    ]);
  });

  it('gives each plan its own worst case', () => {
    const { worstCases } = ranked(priced('a', '100', '$10.00'), priced('b', '200', '$10.00'));
    expect(worstCases).toMatchObject([
      { variantId: 'a', worstCase: { bound: { cents: usd('4200') } } },
      { variantId: 'b', worstCase: { bound: { cents: usd('5400') } } },
    ]);
  });
});

describe('worst-case exclusions', () => {
  it('are left out when no benefit is affected, and name affected ones in order', () => {
    const ids = (variant: PlanVariant) =>
      run(variant, scenario('none')).worstCase?.exclusions.map((item) => item.id) ?? [];
    expect(ids(plan([benefit(names.generic, '$5.00', 'Not Applicable')]))).toEqual([
      'PREMIUMS_NOT_CAPPED',
      'NON_COVERED_SERVICES',
      'OUT_OF_NETWORK_AND_BALANCE_BILLING',
      'COSTS_AFTER_COVERAGE_ENDS',
      'EXCEPTED_BENEFITS',
    ]);
    const excluded = { excludedFromMoop: true };
    const variant = plan([
      benefit(names.specialist, '$5.00', 'Not Applicable', excluded),
      benefit(names.generic, '$5.00', 'Not Applicable', excluded),
      { ...benefit(names.therapy, '$5.00', 'Not Applicable', excluded), covered: false },
    ]);
    expect(
      run(variant, scenario('none')).worstCase?.exclusions.find(
        (item) => item.id === 'EXCLUDED_FROM_MOOP',
      )?.benefits,
    ).toEqual([names.generic, names.specialist]);
  });
});

it('gives leftover cents to the earliest of equal parts', () => {
  expect(allocate(cents(5n), [1n, 1n, 1n, 1n])).toEqual([2n, 1n, 1n, 1n]);
});
