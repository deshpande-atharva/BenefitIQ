import { describe, expect, it } from 'vitest';
import {
  compare,
  evaluate,
  type CareEvent,
  type Household,
  type Line,
  type PlanVariant,
  type VariantEligibility,
} from '../src/index.ts';
import { computePremium } from '../src/premium.ts';
import { simulate } from '../src/simulate.ts';
import { worstCase } from '../src/worst-case.ts';
import {
  adult,
  benefit,
  event,
  household,
  knownCents,
  limits,
  member,
  names,
  noModifiers,
  notCovered,
  numbered,
  plan,
  rate,
  scenario,
  snapshot,
  standardOnly,
  usd,
} from './support/fixtures.ts';

const ignore = () => undefined;

/** Each case is derived by hand in docs/rules/GOLDEN_CASES.md. */
const golden = (id: string, title: string, run: () => void) => {
  it(`${id} ${title}`, run);
};

function premiumOf(people: Household, variant: PlanVariant = plan([])) {
  const premium = computePremium(variant, people, ignore);
  if (premium.state !== 'KNOWN') throw new Error('Expected a known premium');
  return premium;
}

/** Deductible, copay, coinsurance, plan payment and non-covered spending, in dollars. */
type Row = readonly [string, string, string, string, string];

const run = (
  variant: PlanVariant,
  events: readonly Omit<CareEvent, 'id' | 'order'>[],
  people = household(),
) => simulate(variant, people, numbered(events), ignore);

function expectLines(lines: readonly Line[], expected: readonly Row[]) {
  expect(
    lines.map(({ result }) =>
      result.state === 'KNOWN'
        ? [
            result.deductible,
            result.copay,
            result.coinsurance,
            result.planPayment,
            result.nonCovered,
          ]
        : result.reason,
    ),
  ).toEqual(expected.map((row) => row.map(usd)));
}

const spouse = member('ben', 'SPOUSE', '1986-06-15');
const child = member('cal', 'CHILD', '2015-06-15');

describe('premiums', () => {
  golden('G01', 'one adult', () => {
    expect(premiumOf(household()).grossAnnual).toBe(usd('6134.40'));
  });

  golden('G02', 'tobacco rate', () => {
    const premium = premiumOf(household([{ ...adult, usesTobacco: true }]));
    expect(premium.members[0]?.rateReason).toBe('TOBACCO_RATE');
    expect(premium.grossAnnual).toBe(usd('7361.28'));
  });

  golden('G03', 'tobacco use below the legal age', () => {
    const premium = premiumOf(household([member('ana', 'SELF', '2006-06-15', true)]));
    expect(premium.members[0]?.rateReason).toBe('BELOW_LEGAL_TOBACCO_AGE');
    expect(premium.grossAnnual).toBe(usd('3600.00'));
  });

  golden('G04', 'fourth child under 21 is not counted', () => {
    const premium = premiumOf(
      household([
        adult,
        spouse,
        member('youngest', 'CHILD', '2021-03-01'),
        member('oldest', 'CHILD', '2010-03-01'),
        member('second', 'CHILD', '2014-03-01'),
        member('third', 'CHILD', '2017-03-01'),
      ]),
    );
    expect(premium.members.filter((item) => !item.counted)).toMatchObject([
      { memberId: 'youngest', countedReason: 'BEYOND_THREE_OLDEST_CHILDREN_UNDER_21' },
    ]);
    expect(premium.grossMonthly).toBe(usd('1672.40'));
    expect(premium.grossAnnual).toBe(usd('20068.80'));
  });

  golden('G05', 'contribution above the premium', () => {
    const premium = premiumOf(household([adult], { monthlyContribution: usd('600') }));
    expect(premium.netAnnual).toBe(0n);
    expect(premium.unusedContributionMonthly).toBe(usd('88.80'));
  });

  golden('G06', 'contribution split between members', () => {
    const premium = premiumOf(
      household([adult, member('ben', 'SPOUSE', '2005-06-15')], {
        monthlyContribution: usd('100'),
      }),
    );
    expect(premium.members.map((item) => item.contributionMonthly)).toEqual([
      usd('56.10'),
      usd('43.90'),
    ]);
    expect(premium.netMonthly).toBe(usd('811.20'));
  });

  golden('G07', 'coverage from July', () => {
    const premium = premiumOf(household([adult], { coverageEffectiveOn: '2027-07-01' }), {
      ...plan([]),
      rates: [rate('41', '520.00')],
    });
    expect(premium.members[0]?.age).toBe(41);
    expect(premium.netAnnual).toBe(usd('3120.00'));
  });

  golden('G08', 'birthday on the effective date', () => {
    const turning = premiumOf(household([member('ana', 'SELF', '1963-01-01')]));
    const dayLater = premiumOf(household([member('ana', 'SELF', '1963-01-02')]));
    expect(turning.grossMonthly).toBe(usd('1200.00'));
    expect(dayLater.grossMonthly).toBe(usd('1150.00'));
  });
});

describe('cost-sharing forms', () => {
  golden('G09', 'copay without deductible', () => {
    const { lines } = run(plan([benefit(names.primaryCare, '$30.00', 'Not Applicable')]), [
      event('PRIMARY_CARE_VISIT', '121.70'),
    ]);
    expectLines(lines, [['0', '30', '0', '91.70', '0']]);
  });

  golden('G10', 'copay above the allowed amount', () => {
    const { lines } = run(plan([benefit(names.primaryCare, '$30.00', 'Not Applicable')]), [
      event('PRIMARY_CARE_VISIT', '20'),
    ]);
    expectLines(lines, [['0', '20', '0', '0', '0']]);
  });

  golden('G11', 'no charge', () => {
    const { lines } = run(plan([benefit(names.laboratory, 'No Charge', 'No Charge')]), [
      event('LABORATORY', '56.04'),
    ]);
    expectLines(lines, [['0', '0', '0', '56.04', '0']]);
  });

  golden('G12', 'no charge after deductible', () => {
    const { lines } = run(
      plan([benefit(names.imaging, 'Not Applicable', 'No Charge after deductible')]),
      [event('ADVANCED_IMAGING', '1500')],
    );
    expectLines(lines, [['1000', '0', '0', '500', '0']]);
  });

  golden('G13', 'copay after a deductible met partway', () => {
    const { lines } = run(
      plan([benefit(names.imaging, '$200.00 Copay after deductible', 'Not Applicable')]),
      [event('ADVANCED_IMAGING', '1500')],
    );
    expectLines(lines, [['1000', '200', '0', '300', '0']]);
  });

  golden('G14', 'copay with deductible', () => {
    const { lines } = run(
      plan([benefit(names.emergency, '$250.00 Copay with deductible', 'Not Applicable')]),
      [event('EMERGENCY_ROOM', '900'), event('EMERGENCY_ROOM', '900')],
    );
    expectLines(lines, [
      ['650', '250', '0', '0', '0'],
      ['350', '250', '0', '300', '0'],
    ]);
  });

  golden('G15', 'copay only until the deductible is met', () => {
    const variant = plan([benefit(names.specialist, '$40.00 Copay with deductible', '0.00%')], {
      limits: [
        ...limits('DEDUCTIBLE', ['500', '500', '1000']),
        ...limits('MOOP', ['3000', '3000', '4000']),
      ],
    });
    const { lines } = run(variant, [
      event('SPECIALIST_VISIT', '600'),
      event('SPECIALIST_VISIT', '600'),
    ]);
    expectLines(lines, [
      ['500', '40', '0', '60', '0'],
      ['0', '0', '0', '600', '0'],
    ]);
  });

  golden('G16', 'coinsurance rounded to the cent', () => {
    const { lines } = run(plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]), [
      event('LABORATORY', '333.33'),
    ]);
    expectLines(lines, [['0', '0', '66.67', '266.66', '0']]);
  });

  golden('G17', 'coinsurance after deductible', () => {
    const { lines } = run(
      plan([benefit(names.imaging, 'Not Applicable', '20.00% Coinsurance after deductible')]),
      [event('ADVANCED_IMAGING', '2000')],
    );
    expectLines(lines, [['1000', '0', '200', '800', '0']]);
  });

  golden('G18', 'copay per day with a maximum number of days', () => {
    const stay = benefit(names.inpatient, '$300.00 Copay per Day', 'Not Applicable');
    const events = [event('INPATIENT_STAY', '10000', { units: 5 })];
    expectLines(run(plan([stay]), events).lines, [['0', '1500', '0', '8500', '0']]);
    expectLines(
      run(plan([stay], { modifiers: { ...noModifiers, inpatientCopayMaximumDays: 3 } }), events)
        .lines,
      [['0', '900', '0', '9100', '0']],
    );
  });

  golden('G19', 'one copay per stay for two services', () => {
    const { lines } = run(
      plan([benefit(names.maternity, '$500.00 Copay per Stay', 'Not Applicable')]),
      [
        event('MATERNITY_STAY', '7000', { units: 2, encounterId: 'birth' }),
        event('MATERNITY_STAY', '1400', { encounterId: 'birth' }),
      ],
    );
    expectLines(lines, [
      ['0', '500', '0', '6500', '0'],
      ['0', '0', '0', '1400', '0'],
    ]);
  });

  golden('G38', 'two services of one emergency visit', () => {
    const { lines } = run(plan([benefit(names.emergency, '$500.00', 'Not Applicable')]), [
      event('EMERGENCY_ROOM', '800', { encounterId: 'visit' }),
      event('EMERGENCY_ROOM', '300', { encounterId: 'visit' }),
    ]);
    expectLines(lines, [
      ['0', '500', '0', '300', '0'],
      ['0', '300', '0', '0', '0'],
    ]);
  });
});

describe('accumulators', () => {
  const imaging = benefit(names.imaging, 'Not Applicable', '20.00% Coinsurance after deductible');

  golden('G20', 'out-of-pocket maximum met within one service', () => {
    const { lines } = run(
      plan([
        benefit(names.inpatient, 'Not Applicable', '50.00% Coinsurance after deductible'),
        benefit(names.primaryCare, '$30.00', 'Not Applicable'),
      ]),
      [event('INPATIENT_STAY', '10000'), event('PRIMARY_CARE_VISIT', '100')],
    );
    expectLines(lines, [
      ['1000', '0', '2000', '7000', '0'],
      ['0', '0', '0', '100', '0'],
    ]);
    expect(lines[1]?.accumulators).toContainEqual({
      limitType: 'MOOP',
      scope: 'COMBINED',
      owner: 'ana',
      limit: usd('3000'),
      atLeast: usd('3000'),
      atMost: usd('3000'),
    });
  });

  golden('G21', 'embedded family deductible', () => {
    const { lines } = run(
      plan([imaging]),
      [
        event('ADVANCED_IMAGING', '1200'),
        event('ADVANCED_IMAGING', '1200', { memberId: 'ben' }),
        event('ADVANCED_IMAGING', '100', { memberId: 'cal' }),
      ],
      household([adult, spouse, child]),
    );
    expectLines(lines, [
      ['1000', '0', '40', '160', '0'],
      ['500', '0', '140', '560', '0'],
      ['0', '0', '20', '80', '0'],
    ]);
  });

  golden('G22', 'family deductible without a per-person limit', () => {
    const { lines } = run(
      plan([imaging], {
        limits: [
          ...limits('DEDUCTIBLE', ['1000', null, '2000']),
          ...limits('MOOP', ['3000', '3000', '4000']),
        ],
      }),
      [event('ADVANCED_IMAGING', '1500'), event('ADVANCED_IMAGING', '1000', { memberId: 'ben' })],
      household([adult, spouse]),
    );
    expectLines(lines, [
      ['1500', '0', '0', '0', '0'],
      ['500', '0', '100', '400', '0'],
    ]);
  });

  golden('G23', 'family out-of-pocket maximum', () => {
    const { lines } = run(
      plan([benefit(names.imaging, 'Not Applicable', '50.00%')]),
      [event('ADVANCED_IMAGING', '10000'), event('ADVANCED_IMAGING', '10000', { memberId: 'ben' })],
      household([adult, spouse]),
    );
    expectLines(lines, [
      ['0', '0', '3000', '7000', '0'],
      ['0', '0', '1000', '9000', '0'],
    ]);
  });

  const drugAndLab = [
    benefit(names.generic, 'Not Applicable', '25.00% Coinsurance after deductible'),
    benefit(names.laboratory, 'Not Applicable', '20.00% Coinsurance after deductible'),
  ];

  golden('G24', 'separate medical and drug deductibles', () => {
    const { lines } = run(
      plan(drugAndLab, {
        deductiblesIntegrated: false,
        limits: [
          ...limits('DEDUCTIBLE', ['1000', '1000', '1500'], 'MEDICAL'),
          ...limits('DEDUCTIBLE', ['200', '200', '400'], 'DRUG'),
          ...limits('MOOP', ['3000', '3000', '4000']),
        ],
      }),
      [event('GENERIC_DRUG', '300'), event('LABORATORY', '900')],
    );
    expectLines(lines, [
      ['200', '0', '25', '75', '0'],
      ['900', '0', '0', '0', '0'],
    ]);
  });

  golden('G25', 'integrated medical and drug deductible', () => {
    const { lines } = run(plan(drugAndLab), [
      event('GENERIC_DRUG', '300'),
      event('LABORATORY', '900'),
    ]);
    expectLines(lines, [
      ['300', '0', '0', '0', '0'],
      ['700', '0', '40', '160', '0'],
    ]);
  });
});

describe('spending outside the maximum', () => {
  golden('G26', 'service that is not covered', () => {
    const result = run(plan([notCovered(names.imaging)]), [event('ADVANCED_IMAGING', '800')]);
    expectLines(result.lines, [['0', '0', '0', '0', '800']]);
    expect(result.lines[0]?.accumulators.every((item) => item.atMost === 0n)).toBe(true);
  });

  golden('G27', 'visits beyond a quantity limit', () => {
    const result = run(
      plan([
        benefit(names.therapy, '$30.00', 'Not Applicable', {
          quantityLimit: { quantity: '20.0', unit: 'Visit(s) per Year' },
        }),
      ]),
      [event('PHYSICAL_THERAPY', '2200', { units: 22 })],
    );
    expect(knownCents(result.memberCostSharing)).toBe(usd('600'));
    expect(knownCents(result.nonCoveredSpending)).toBe(usd('200'));
    expect(result.lines.slice(19).map((line) => line.coverage)).toEqual([
      'COVERED',
      'QUANTITY_LIMIT_EXCEEDED',
      'QUANTITY_LIMIT_EXCEEDED',
    ]);
  });

  golden('G28', 'benefit excluded from the maximum', () => {
    const result = run(
      plan([benefit(names.imaging, 'Not Applicable', '50.00%', { excludedFromMoop: true })]),
      [event('ADVANCED_IMAGING', '8000')],
    );
    expect(knownCents(result.nonQualifyingCostSharing)).toBe(usd('4000'));
    expect(knownCents(result.qualifyingCostSharing)).toBe(0n);
    expect(result.lines[0]?.accumulators.filter((item) => item.limitType === 'MOOP')).toMatchObject(
      [{ atLeast: 0n, atMost: 0n }],
    );
  });
});

describe('plan modifiers and gaps', () => {
  golden('G29', 'primary care visits before cost sharing', () => {
    const { lines } = run(
      plan([benefit(names.primaryCare, '$40.00', 'Not Applicable')], {
        modifiers: { ...noModifiers, freePrimaryCareVisits: 3 },
      }),
      [event('PRIMARY_CARE_VISIT', '486.80', { units: 4 })],
    );
    expectLines(lines, [
      ['0', '0', '0', '121.70', '0'],
      ['0', '0', '0', '121.70', '0'],
      ['0', '0', '0', '121.70', '0'],
      ['0', '40', '0', '81.70', '0'],
    ]);
  });

  golden('G30', 'service after one with unsupported cost sharing', () => {
    const result = run(
      plan([
        benefit(
          names.emergency,
          '$500.00 Copay after deductible',
          '20.00% Coinsurance after deductible',
        ),
        benefit(names.primaryCare, '$30.00', 'Not Applicable'),
        benefit(names.laboratory, 'Not Applicable', '20.00% Coinsurance after deductible'),
      ]),
      [
        event('EMERGENCY_ROOM', '2500'),
        event('PRIMARY_CARE_VISIT', '121.70'),
        event('LABORATORY', '100'),
      ],
    );
    expect(result.memberCostSharing).toEqual({
      state: 'PARTIAL',
      knownCents: usd('30'),
      gaps: [
        { component: 'e1', state: 'UNSUPPORTED', reason: 'COMBINATION_UNDEFINED' },
        { component: 'e3', state: 'UNKNOWN', reason: 'ACCUMULATOR_UNCERTAIN' },
      ],
    });
  });

  golden('G31', 'service outside the network', () => {
    const result = run(plan([benefit(names.imaging, 'Not Applicable', '20.00%')]), [
      event('ADVANCED_IMAGING', '1000', { network: 'OUT_OF_NETWORK' }),
    ]);
    expect(result.memberCostSharing).toEqual({
      state: 'UNSUPPORTED',
      gaps: [{ component: 'e1', state: 'UNSUPPORTED', reason: 'NETWORK_NOT_MODELED' }],
    });
  });
});

describe('worst-case bound', () => {
  const bound = (variant: PlanVariant, people: Household) =>
    worstCase(variant, people, computePremium(variant, people, ignore));

  golden('G32', 'one person, with exclusions', () => {
    const result = bound(
      plan([
        benefit(names.emergency, '$500.00', '20.00%'),
        benefit(names.imaging, 'Not Applicable', '50.00%', { excludedFromMoop: true }),
      ]),
      household(),
    );
    expect(knownCents(result.bound)).toBe(usd('9134.40'));
    expect(result.exclusions.map((item) => [item.id, item.benefits])).toEqual([
      ['PREMIUMS_NOT_CAPPED', []],
      ['NON_COVERED_SERVICES', []],
      ['OUT_OF_NETWORK_AND_BALANCE_BILLING', []],
      ['COSTS_AFTER_COVERAGE_ENDS', []],
      ['EXCEPTED_BENEFITS', []],
      ['EXCLUDED_FROM_MOOP', [names.imaging]],
      ['UNSUPPORTED_COST_SHARING', [names.emergency]],
    ]);
  });

  golden('G33', 'family with a contribution and separate maximums', () => {
    const variant = plan([], {
      moopIntegrated: false,
      limits: [
        ...limits('MOOP', ['3000', '3000', '6000'], 'MEDICAL'),
        ...limits('MOOP', ['1000', '1000', '2000'], 'DRUG'),
      ],
    });
    const result = bound(variant, household([adult, spouse], { monthlyContribution: usd('400') }));
    expect(result.limitBasis).toBe('FAMILY_PER_GROUP');
    expect(knownCents(result.bound)).toBe(usd('15468.80'));
  });

  golden('G34', 'missing maximum', () => {
    const result = bound(plan([], { limits: [] }), household());
    expect(result.bound).toEqual({
      state: 'UNKNOWN',
      gaps: [{ component: 'outOfPocketMaximum', state: 'UNKNOWN', reason: 'LIMIT_NOT_FILED' }],
    });
  });
});

describe('comparison', () => {
  const inpatient = (copay: string, coinsurance: string) => [
    benefit(names.inpatient, copay, coinsurance),
  ];
  const lean = plan(inpatient('Not Applicable', '20.00% Coinsurance after deductible'), {
    variantId: '90001ZZ0010001-01',
    rates: [rate('40', '300.00')],
    limits: [
      ...limits('DEDUCTIBLE', ['5000', '5000', '10000']),
      ...limits('MOOP', ['8000', '8000', '16000']),
    ],
  });
  const rich = plan(inpatient('$500.00 Copay per Stay', 'Not Applicable'), {
    variantId: '90002ZZ0010001-01',
    rates: [rate('40', '500.00')],
  });
  const none = scenario('none');

  golden('G35', 'ranking reversal', () => {
    const result = compare({
      snapshot: snapshot(lean, rich),
      household: household(),
      eligibility: standardOnly,
      scenarios: [none, scenario('stay', event('INPATIENT_STAY', '10000'))],
    });
    if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
    expect(result.scenarios.map(({ ranked }) => ranked)).toEqual([
      [
        { variantId: lean.variantId, rank: 1, totalCents: usd('3600') },
        { variantId: rich.variantId, rank: 2, totalCents: usd('6000') },
      ],
      [
        { variantId: rich.variantId, rank: 1, totalCents: usd('6500') },
        { variantId: lean.variantId, rank: 2, totalCents: usd('9600') },
      ],
    ]);
    expect(result.reversals).toEqual([
      {
        variants: [lean.variantId, rich.variantId],
        firstCostsLessIn: ['none'],
        secondCostsLessIn: ['stay'],
      },
    ]);
  });

  describe('eligibility for variants', () => {
    const silver = (suffix: string, csrVariation: string) =>
      plan([], {
        variantId: `90001ZZ0010001-${suffix}`,
        csrVariation,
        rates: [rate('40', '500.00')],
      });
    const offered = snapshot(
      silver('00', 'Standard Silver Off Exchange Plan'),
      silver('01', 'Standard Silver On Exchange Plan'),
      silver('02', 'Zero Cost Sharing Plan Variation'),
      silver('03', 'Limited Cost Sharing Plan Variation'),
      silver('05', '87% AV Level Silver Plan'),
      silver('06', '94% AV Level Silver Plan'),
    );
    const shown = (eligibility: VariantEligibility) => {
      const result = compare({
        snapshot: offered,
        household: household(),
        eligibility,
        scenarios: [none],
      });
      if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
      return {
        compared: result.worstCases.map((item) => item.variantId.slice(-2)),
        excluded: result.excluded.map((item) => [item.variantId.slice(-2), item.reason]),
      };
    };

    golden('G39', 'ICHRA participant and reduced cost sharing', () => {
      expect(shown({ ichra: 'ACCEPTED', variation: 'SILVER_87' })).toEqual({
        compared: ['00', '01'],
        excluded: [
          ['02', 'NOT_DECLARED_ELIGIBLE'],
          ['03', 'NOT_DECLARED_ELIGIBLE'],
          ['05', 'ICHRA_BARS_PREMIUM_TAX_CREDIT'],
          ['06', 'NOT_DECLARED_ELIGIBLE'],
        ],
      });
    });

    golden('G40', 'household eligible for reduced cost sharing', () => {
      expect(shown({ ichra: 'UNAFFORDABLE_AND_OPTED_OUT', variation: 'SILVER_87' })).toEqual({
        compared: ['00', '05'],
        excluded: [
          ['01', 'REPLACED_BY_VARIATION'],
          ['02', 'NOT_DECLARED_ELIGIBLE'],
          ['03', 'NOT_DECLARED_ELIGIBLE'],
          ['06', 'NOT_DECLARED_ELIGIBLE'],
        ],
      });
    });

    golden('G41', 'ICHRA participant and the limited variation', () => {
      expect(shown({ ichra: 'ACCEPTED', variation: 'LIMITED_COST_SHARING' })).toEqual({
        compared: ['00', '03'],
        excluded: [
          ['01', 'REPLACED_BY_VARIATION'],
          ['02', 'NOT_DECLARED_ELIGIBLE'],
          ['05', 'NOT_DECLARED_ELIGIBLE'],
          ['06', 'NOT_DECLARED_ELIGIBLE'],
        ],
      });
    });
  });

  golden('G36', 'ranking that changes with prices', () => {
    const result = compare({
      snapshot: snapshot(lean, rich),
      household: household(),
      eligibility: standardOnly,
      scenarios: [scenario('stay', event('INPATIENT_STAY', '4000'))],
    });
    if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
    expect(result.scenarios[0]?.ranked.map((item) => item.totalCents)).toEqual([
      usd('6500'),
      usd('7600'),
    ]);
    expect(
      result.sensitivity.map(({ stamp, changes }) => [stamp.allowedAmountMultiplier, changes]),
    ).toEqual([
      [
        '1/2',
        [
          { variantId: lean.variantId, baseRank: 2, rank: 1 },
          { variantId: rich.variantId, baseRank: 1, rank: 2 },
        ],
      ],
      ['3/2', []],
    ]);
  });

  golden('G37', 'full evaluation of one household', () => {
    const result = evaluate({
      snapshot: snapshot(lean),
      countyFips: '99001',
      variantId: lean.variantId,
      household: household([adult], { monthlyContribution: usd('250') }),
      scenario: scenario(
        'mixed',
        event('INPATIENT_STAY', '10000'),
        event('OVER_THE_COUNTER_DRUG', '11.48'),
      ),
    });
    if (result.status !== 'EVALUATED') throw new Error('Expected an evaluation');
    expect(knownCents(result.totalHouseholdExpenditure)).toBe(usd('6611.48'));
    expect(result.stamp).toEqual({
      engineVersion: '1.2.0',
      datasetVersionId: '7',
      planYear: 2027,
      parameterVersion: '2027.1',
      mappingVersion: '2027.1',
      scenarioId: 'mixed',
      scenarioVersion: 1,
      allowedAmountMultiplier: '1/1',
    });
  });
});
