import { describe, expect, it } from 'vitest';
import {
  compare,
  evaluate,
  illustrateNetCost,
  minimumClassSize,
  testEmployeePtcAffordability,
  testEmployerSafeHarbor,
  validatePolicy,
  type CareEvent,
  type ClassMember,
  type EmployeePtcInput,
  type EmployerSafeHarborInput,
  type Household,
  type IchraPolicy,
  type IllustrativeNetCostInput,
  type Line,
  type PlanVariant,
  type VariantEligibility,
} from '../src/index.ts';
import { computePremium } from '../src/premium.ts';
import { simulate } from '../src/simulate.ts';
import { worstCase } from '../src/worst-case.ts';
import {
  amounts,
  classMember,
  classMembers,
  dates,
  employeeClass,
  groupPlanOnly,
  harborInput,
  policyOf,
  povertyLine,
  ptcInput,
  salary,
} from './support/affordability.ts';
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
      ['0', '0', '0', '300', '0'],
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
      engineVersion: '1.6.0',
      datasetVersionId: '7',
      planYear: 2027,
      parameterVersion: '2027.2',
      mappingVersion: '2027.1',
      scenarioId: 'mixed',
      scenarioVersion: 1,
      allowedAmountMultiplier: '1/1',
    });
  });
});

describe('employee premium tax credit test', () => {
  const run = (extra: Partial<EmployeePtcInput>) => {
    const result = testEmployeePtcAffordability(ptcInput(extra));
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    return result;
  };

  golden('G42', 'contribution equal to the limit', () => {
    const equal = run({ selfOnlyMonthlyAllowance: usd('0.20') });
    expect(equal.outcome).toEqual({
      state: 'KNOWN',
      affordableForEmployee: true,
      lcspMonthly: usd('511.20'),
      allowanceMonthly: usd('0.20'),
      requiredContributionMonthly: usd('511.00'),
      limitMonthlyExact: '51100/1',
      highestPassingContributionMonthly: usd('511.00'),
    });
    expect(equal.consequence.id).toBe('BARRED_BY_AFFORDABILITY');
    expect(run({ selfOnlyMonthlyAllowance: usd('0.19') }).outcome).toMatchObject({
      affordableForEmployee: false,
      requiredContributionMonthly: usd('511.01'),
    });
  });

  golden('G43', 'unaffordable offer, by decision', () => {
    const offer = { annualHouseholdIncome: usd('24000.00') };
    expect(run(offer).outcome).toMatchObject({
      affordableForEmployee: false,
      requiredContributionMonthly: usd('211.20'),
      limitMonthlyExact: '20440/1',
    });
    expect(run({ ...offer, decision: 'OPTED_OUT' }).consequence.id).toBe('POSSIBLE_AFTER_OPT_OUT');
    expect(run({ ...offer, decision: 'UNDECIDED' }).consequence.id).toBe(
      'POSSIBLE_ONLY_WITH_OPT_OUT',
    );
    expect(run({ ...offer, decision: 'ACCEPTED' }).consequence.id).toBe('BARRED_BY_ACCEPTANCE');
    expect(run({ ...offer, decision: 'OPTED_OUT' }).premiumTaxCredit).toMatchObject({
      state: 'UNSUPPORTED',
      gaps: [{ reason: 'PTC_ESTIMATE_NOT_MODELED' }],
    });
  });

  golden('G67', 'employee hired during the year', () => {
    const july = {
      monthStartsOn: '2027-07-01',
      snapshot: snapshot(plan([], { rates: [rate('40', '511.20'), rate('41', '525.00')] })),
    };
    const hired = run({ ...july, ichraEffectiveOn: '2027-07-01' });
    expect(hired.stamp.age).toEqual({
      basis: 'EXCHANGE_COVERAGE_START',
      on: '2027-07-01',
      age: 41,
    });
    expect(hired.outcome).toMatchObject({
      lcspMonthly: usd('525.00'),
      requiredContributionMonthly: usd('225.00'),
    });
    const colleague = run({ ...july, ichraEffectiveOn: '2027-01-01' });
    expect(colleague.stamp.age).toMatchObject({ on: '2027-01-01', age: 40 });
    expect(colleague.outcome).toMatchObject({ requiredContributionMonthly: usd('211.20') });
  });

  golden('G44', 'which plan is the lowest-cost silver plan', () => {
    const silver = (id: string, amount: string, extra: Partial<PlanVariant> = {}) =>
      plan([], { planId: id, variantId: `${id}-01`, rates: [rate('40', amount)], ...extra });
    const { outcome, stamp } = run({
      snapshot: snapshot(
        silver('A', '520.00'),
        silver('B', '505.00'),
        silver('C', '300.00', { metalLevel: 'Bronze' }),
        silver('D', '400.00', { csrVariation: 'Standard Silver Off Exchange Plan' }),
        silver('E', '410.00', { csrVariation: '94% AV Level Silver Plan' }),
      ),
    });
    expect(outcome).toMatchObject({
      lcspMonthly: usd('505.00'),
      requiredContributionMonthly: usd('205.00'),
    });
    expect(stamp.lcsp).toMatchObject({ label: 'derived from Exchange PUFs', planId: 'B' });
  });
});

describe('employer safe harbors', () => {
  const run = (extra: Partial<EmployerSafeHarborInput>) => {
    const result = testEmployerSafeHarbor(harborInput(extra));
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    return result;
  };
  const answer = (extra: Partial<EmployerSafeHarborInput>) => {
    const { outcome } = run(extra);
    return outcome.state === 'KNOWN'
      ? [outcome.requiredContributionMonthly, outcome.safeHarborMet]
      : outcome.state;
  };

  golden('G45', 'contribution equal to the salaried limit', () => {
    const { outcome } = run({ selfOnlyMonthlyAllowance: usd('89.00') });
    expect(outcome).toEqual({
      state: 'KNOWN',
      safeHarborMet: true,
      lcspMonthly: usd('600.00'),
      allowanceMonthly: usd('89.00'),
      requiredContributionMonthly: usd('511.00'),
      limitMonthlyExact: '51100/1',
      highestPassingContributionMonthly: usd('511.00'),
    });
    expect(answer({ selfOnlyMonthlyAllowance: usd('88.99') })).toEqual([usd('511.01'), false]);
  });

  golden('G46', 'poverty line for 2027 on the mainland', () => {
    const proxy = povertyLine;
    const met = run({ proxy, selfOnlyMonthlyAllowance: usd('464.08') });
    expect(met.outcome).toMatchObject({
      safeHarborMet: true,
      requiredContributionMonthly: usd('135.92'),
      limitMonthlyExact: '67963/5',
      highestPassingContributionMonthly: usd('135.92'),
    });
    expect(met.stamp.safeHarbor.parameterId).toBe('poverty-guideline-contiguous-2026');
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('464.07') })).toEqual([
      usd('135.93'),
      false,
    ]);
  });

  golden('G47', 'Form W-2 wages for a full year', () => {
    const proxy = {
      kind: 'FORM_W2_WAGES',
      annualWages: usd('45000.00'),
      monthsEmployed: 12,
      wages: 'FINAL',
      contributionConsistent: true,
    } as const;
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('216.75') })).toEqual([
      usd('383.25'),
      true,
    ]);
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('216.74') })).toEqual([
      usd('383.26'),
      false,
    ]);
  });

  golden('G48', 'Form W-2 wages for part of a year', () => {
    const proxy = {
      kind: 'FORM_W2_WAGES',
      annualWages: usd('30000.00'),
      monthsEmployed: 8,
      wages: 'FINAL',
      contributionConsistent: true,
    } as const;
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('216.75') })).toEqual([
      usd('383.25'),
      true,
    ]);
    expect(answer({ proxy: { ...proxy, monthsEmployed: 12 } })).toEqual([usd('400.00'), false]);
  });

  golden('G49', 'hourly rate that fell', () => {
    const proxy = {
      kind: 'RATE_OF_PAY_HOURLY',
      rateOnFirstDayOfPlanYear: usd('20.00'),
      lowestRateInMonth: usd('18.00'),
    } as const;
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('360.86') })).toEqual([
      usd('239.14'),
      true,
    ]);
    expect(answer({ proxy, selfOnlyMonthlyAllowance: usd('360.85') })).toEqual([
      usd('239.15'),
      false,
    ]);
    const raised = { ...proxy, lowestRateInMonth: usd('25.00') };
    expect(run({ proxy: raised }).outcome).toMatchObject({ limitMonthlyExact: '26572/1' });
  });

  golden('G50', 'salary that was reduced', () => {
    const proxy = { ...salary('5000.00'), salaryReduced: true };
    expect(run({ proxy }).outcome).toMatchObject({
      state: 'UNSUPPORTED',
      gaps: [{ reason: 'SALARY_REDUCED' }],
    });
  });

  golden('G51', 'residence and worksite in different rating areas', () => {
    const proxy = salary('4000.00');
    expect(answer({ proxy, locationBasis: 'RESIDENCE' })).toEqual([usd('400.00'), true]);
    expect(answer({ proxy, locationBasis: 'PRIMARY_WORKSITE' })).toEqual([usd('450.00'), false]);
  });

  golden('G52', 'remote work with no site to report to', () => {
    const { outcome, stamp } = run({ locationBasis: 'PRIMARY_WORKSITE', worksite: null });
    expect(outcome).toMatchObject({ requiredContributionMonthly: usd('400.00') });
    expect(stamp.location).toMatchObject({
      basis: 'RESIDENCE_FOR_REMOTE_WORK',
      countyFips: '99001',
    });
  });

  golden('G53', 'look-back month of a calendar-year plan', () => {
    const lookBack = run({ monthStartsOn: '2027-09-01' });
    expect(lookBack.outcome).toMatchObject({ lcspMonthly: usd('600.00') });
    expect(lookBack.stamp.lookBack).toEqual({
      basis: 'LOOK_BACK_MONTH',
      premiumMonth: '2026-01-01',
    });
    expect(run({ lookBack: 'CURRENT_MONTH' }).outcome).toMatchObject({
      lcspMonthly: usd('700.00'),
    });
  });

  golden('G54', 'look-back month of a plan year from July', () => {
    const later = run({
      planYearStartsOn: '2027-07-01',
      monthStartsOn: '2028-02-01',
      ichraEffectiveOn: '2027-07-01',
    });
    expect(later.outcome).toMatchObject({
      lcspMonthly: usd('700.00'),
      requiredContributionMonthly: usd('500.00'),
      safeHarborMet: true,
    });
    expect(later.stamp.lookBack.premiumMonth).toBe('2027-01-01');
    expect(later.stamp.percentage?.parameterId).toBe('required-contribution-2027');
  });

  golden('G55', 'birthday during the plan year', () => {
    const birthday = { dateOfBirth: '1987-07-01', monthStartsOn: '2027-08-01' };
    const fixed = run(birthday);
    expect(fixed.outcome).toMatchObject({ lcspMonthly: usd('590.00') });
    expect(fixed.stamp.age).toEqual({
      basis: 'FIRST_DAY_OF_PLAN_YEAR',
      on: '2027-01-01',
      age: 39,
    });
    const joined = run({ ...birthday, ichraEffectiveOn: '2027-08-01' });
    expect(joined.outcome).toMatchObject({ lcspMonthly: usd('600.00') });
    expect(joined.stamp.age).toEqual({
      basis: 'FIRST_DAY_ICHRA_CAN_TAKE_EFFECT',
      on: '2027-08-01',
      age: 40,
    });
  });

  golden('G56', 'the employee test and a safe harbor disagree', () => {
    const allowance = { selfOnlyMonthlyAllowance: usd('300.00') };
    const employee = testEmployeePtcAffordability(
      ptcInput({ ...allowance, annualHouseholdIncome: usd('90000.00') }),
    );
    const employer = run({
      ...allowance,
      proxy: {
        kind: 'RATE_OF_PAY_HOURLY',
        rateOnFirstDayOfPlanYear: usd('15.00'),
        lowestRateInMonth: usd('15.00'),
      },
    });
    expect(employee).toMatchObject({
      outcome: {
        affordableForEmployee: true,
        requiredContributionMonthly: usd('211.20'),
        highestPassingContributionMonthly: usd('766.50'),
      },
    });
    expect(employer.outcome).toMatchObject({
      safeHarborMet: false,
      requiredContributionMonthly: usd('300.00'),
      highestPassingContributionMonthly: usd('199.29'),
    });
  });
});

describe('class rules', () => {
  const broken = (policy: IchraPolicy, members: readonly ClassMember[], expected = 60) => {
    const result = validatePolicy(policy, members, expected);
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    expect(result.publishable).toBe(result.violations.length === 0);
    return result.violations.map(({ ruleId, employeeIds }) => [ruleId, employeeIds]);
  };
  const everyone = [classMember('young', { age: 25 }), classMember('old', { age: 60 })];

  golden('G57', 'amount for the oldest is exactly three times the youngest', () => {
    const allowances = amounts([0, 0, 200], [50, 0, 600]);
    expect(
      broken(policyOf([employeeClass('all', [{ kind: 'FULL_TIME' }], { allowances })]), everyone),
    ).toEqual([]);
  });

  golden('G58', 'amount for the oldest is more than three times the youngest', () => {
    const allowances = amounts([0, 0, 200], [50, 0, 601]);
    const policy = policyOf([employeeClass('all', [{ kind: 'FULL_TIME' }], { allowances })]);
    expect(broken(policy, everyone)).toEqual([['AGE_RATIO_ABOVE_THREE', ['old']]]);
    expect(broken(policy, [classMember('a', { age: 55 }), classMember('b', { age: 60 })])).toEqual(
      [],
    );
  });

  const bySalary = policyOf([
    employeeClass('salaried', [{ kind: 'SALARIED' }]),
    employeeClass('hourly', [{ kind: 'NON_SALARIED' }], groupPlanOnly),
  ]);

  golden('G59', 'class size for an employer with fewer than 100 employees', () => {
    expect(minimumClassSize(99)).toBe(10);
    expect(broken(bySalary, classMembers(10), 99)).toEqual([]);
    expect(broken(bySalary, classMembers(9), 99)).toEqual([
      ['CLASS_TOO_SMALL', classMembers(9).map((item) => item.id)],
    ]);
  });

  golden('G60', 'class size for an employer with 100 to 200 employees', () => {
    expect([100, 159, 200].map(minimumClassSize)).toEqual([10, 15, 20]);
    expect(broken(bySalary, classMembers(15), 159)).toEqual([]);
    expect(broken(bySalary, classMembers(14), 159)).toHaveLength(1);
  });

  golden('G61', 'class size for an employer with more than 200 employees', () => {
    expect(minimumClassSize(201)).toBe(20);
    expect(broken(bySalary, classMembers(20), 5_000)).toEqual([]);
    expect(broken(bySalary, classMembers(19), 5_000)).toHaveLength(1);
  });

  golden('G62', 'group plan and ICHRA for one class', () => {
    const both = employeeClass('all', [{ kind: 'FULL_TIME' }], { groupPlanOffered: true });
    const members = [
      classMember('before', { hiredOn: '2026-12-31' }),
      classMember('after', { hiredOn: '2027-01-01' }),
    ];
    expect(broken(policyOf([both]), members)).toEqual([
      ['GROUP_PLAN_AND_ICHRA', ['before', 'after']],
    ]);
    expect(broken(policyOf([{ ...both, ichraForHiresFrom: '2027-01-01' }]), members)).toEqual([]);
    expect(broken(policyOf([{ ...both, ichraForHiresFrom: '2019-12-31' }]), members)).toEqual([
      ['HIRE_DATE_BEFORE_2020', ['before', 'after']],
    ]);
  });

  golden('G63', 'amounts that vary with dependents', () => {
    const withRows = (...rows: (readonly [number, number, number])[]) =>
      policyOf([employeeClass('all', [{ kind: 'FULL_TIME' }], { allowances: amounts(...rows) })]);
    const members = [...everyone, classMember('parent', { dependents: 2 })];
    expect(broken(withRows([0, 0, 300], [0, 1, 400], [50, 0, 500], [50, 1, 600]), members)).toEqual(
      [],
    );
    expect(broken(withRows([0, 0, 300], [0, 1, 400], [50, 0, 500], [50, 1, 650]), members)).toEqual(
      [['DEPENDENT_INCREASE_VARIES', ['parent']]],
    );
    expect(broken(withRows([0, 0, 300], [0, 1, 250]), members)).toEqual([
      ['AMOUNT_FALLS_WITH_DEPENDENTS', ['young', 'old', 'parent']],
    ]);
  });
});

describe('illustrative net cost', () => {
  const run = (extra: Partial<IllustrativeNetCostInput>) => {
    const result = illustrateNetCost({
      ...dates,
      employeeId: 'ana',
      variantId: '90001ZZ0010001-01',
      members: [adult],
      coverageEffectiveOn: '2027-01-01',
      monthlyAllowance: usd('300.00'),
      decision: 'ACCEPTED',
      affordableForEmployee: null,
      variation: null,
      snapshot: snapshot(plan([])),
      ...extra,
    });
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    return [
      result.grossMonthly,
      result.allowanceUsedMonthly,
      result.netMonthly,
      result.netAnnual,
    ].map(knownCents);
  };

  golden('G64', 'named plan after the allowance', () => {
    expect(run({})).toEqual([usd('511.20'), usd('300.00'), usd('211.20'), usd('2534.40')]);
    expect(run({ coverageEffectiveOn: '2027-03-01', monthStartsOn: '2027-03-01' })).toEqual([
      usd('511.20'),
      usd('300.00'),
      usd('211.20'),
      usd('2112.00'),
    ]);
  });

  golden('G65', 'allowance at and above the premium', () => {
    const covered = [usd('511.20'), usd('511.20'), 0n, 0n];
    expect(run({ monthlyAllowance: usd('511.20') })).toEqual(covered);
    expect(run({ monthlyAllowance: usd('600.00') })).toEqual(covered);
    expect(run({ monthlyAllowance: usd('511.19') })[2]).toBe(usd('0.01'));
  });

  golden('G66', 'employee who opted out of an unaffordable ICHRA', () => {
    for (const affordableForEmployee of [false, null])
      expect(run({ decision: 'OPTED_OUT', affordableForEmployee })).toEqual([
        usd('511.20'),
        'UNSUPPORTED',
        'UNSUPPORTED',
        'UNSUPPORTED',
      ]);
  });

  golden('G68', 'employee who opted out of an affordable ICHRA', () => {
    const optedOut = { decision: 'OPTED_OUT', affordableForEmployee: true } as const;
    expect(run(optedOut)).toEqual([usd('511.20'), 0n, usd('511.20'), usd('6134.40')]);
    // The finding matters only after an opt-out.
    expect(run({ affordableForEmployee: true })[2]).toBe(usd('211.20'));
  });
});
