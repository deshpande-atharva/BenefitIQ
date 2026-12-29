import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exampleFile, examplePolicies, exampleWorkforce } from '../fixtures/affordability.ts';
import { resultHash } from '../hash/sha256.ts';
import {
  assessWorkforce,
  belongsTo,
  cents,
  classRules,
  derivedLcsp,
  engineVersion,
  illustrateNetCost,
  incomeProxySources,
  inputCadence,
  minimumSizeApplies,
  officialLcsp,
  parameters,
  parameterVersion,
  permittedCriteria,
  policyProblems,
  primaryWorksite,
  ptcConsequences,
  resolveInput,
  safeHarborNotice,
  scheduledAllowance,
  testEmployeePtcAffordability,
  testEmployerSafeHarbor,
  validatePolicy,
  type AssessmentInput,
  type ClassCriterion,
  type ClassMember,
  type Employee,
  type EmployeeAssessment,
  type EmployeeClass,
  type IchraPolicy,
  type IncomeProxy,
  type OfficialLcspTable,
  type PlanSnapshot,
  type Workforce,
} from '../src/index.ts';
import {
  amounts,
  classMember,
  classMembers,
  dates,
  employeeClass,
  groupPlanOnly,
  harborInput,
  lcspRow,
  policyOf,
  povertyLine,
  ptcInput,
  table,
  tables,
} from './support/affordability.ts';
import { adult, member, plan, rate, snapshot, usd } from './support/fixtures.ts';

const ages = [
  '0-14',
  ...Array.from({ length: 49 }, (_, index) => String(index + 15)),
  '64 and over',
];
const flat = (amount: string) => ages.map((band) => rate(band, amount));

/** An invented county snapshot for the fixture's named plans. */
const county = (countyFips: string, planId: string, amount: string): PlanSnapshot => ({
  ...snapshot(
    plan([], { planId, variantId: `${planId}-01`, rates: flat(amount) }),
    plan([], {
      planId,
      variantId: `${planId}-05`,
      csrVariation: '87% AV Level Silver Plan',
      rates: flat(amount),
    }),
  ),
  countyFips,
});

const counties = ['55025', '55027', '55047', '55105'];
const assessment = (extra: Partial<AssessmentInput> = {}): AssessmentInput => ({
  workforce: exampleWorkforce(),
  policies: [{ from: '2027-01-01', value: validPolicy }],
  monthStartsOn: '2027-01-01',
  lookBack: 'LOOK_BACK_MONTH',
  locationBases: ['RESIDENCE', 'PRIMARY_WORKSITE'],
  tables: [
    table(2026, '2025-12-10', [
      lcspRow('55025', '540.00'),
      lcspRow('55027', '630.00'),
      lcspRow('55047', '600.00'),
      lcspRow('55105', '560.00'),
    ]),
  ],
  snapshots: [
    county('55025', '94529WI0240079', '640.00'),
    county('55027', '38345WI0010163', '720.00'),
    county('55047', '38345WI0010163', '740.00'),
    county('55105', '58326WI0090022', '680.00'),
  ],
  ...extra,
});

const first = <T>(items: readonly T[]): T => {
  const [item] = items;
  if (item === undefined) throw new Error('Expected an item');
  return item;
};
const validPolicy = first(examplePolicies);

function assess(extra: Partial<AssessmentInput> = {}) {
  const result = assessWorkforce(assessment(extra));
  if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
  return result;
}
const employeeId = (number: number) => `employee-${String(number).padStart(3, '0')}`;
const find = (items: readonly EmployeeAssessment[], number: number) => {
  const found = items.find((item) => item.employeeId === employeeId(number));
  if (!found) throw new Error('No such employee');
  return found;
};
/** The three tests of one employee, or a failure when there is no offer. */
function offerOf(extra: Partial<AssessmentInput>, number: number) {
  const { offer } = find(assess(extra).employees, number);
  if (!offer) throw new Error('No offer');
  const harbors = offer.employerSafeHarbors.map((item) => {
    if (item.status === 'INVALID') throw new Error('Invalid');
    return item;
  });
  if (offer.employeePtc.status === 'INVALID' || offer.netCost?.status === 'INVALID')
    throw new Error('Invalid');
  return { ...offer, employeePtc: offer.employeePtc, netCost: offer.netCost, harbors };
}
const change = (number: number, extra: Partial<Employee>): Workforce => {
  const workforce = exampleWorkforce();
  return {
    ...workforce,
    employees: workforce.employees.map((item) =>
      item.id === employeeId(number) ? { ...item, ...extra } : item,
    ),
  };
};

describe('the official premium', () => {
  const look = (
    items: Parameters<typeof officialLcsp>[0],
    location = { countyFips: '99001', zipCode: null as string | null },
    by = '2027-01-01',
  ) => officialLcsp(items, 2026, by, location, 40);

  it('is unknown, never zero, outside the table', () => {
    expect(look([])).toEqual({ state: 'UNKNOWN', reason: 'LCSP_TABLE_NOT_LOADED' });
    expect(look(tables, { countyFips: '99999', zipCode: null })).toEqual({
      state: 'UNKNOWN',
      reason: 'LCSP_LOCATION_NOT_IN_TABLE',
    });
    const short = [table(2026, '2025-12-10', [lcspRow('99001', '1.00', {}, { monthly: [] })])];
    expect(look(short)).toMatchObject({ reason: 'LCSP_LOCATION_NOT_IN_TABLE' });
  });

  it('needs a ZIP code only where the county is split', () => {
    const split = [
      table(2026, '2025-12-10', [
        lcspRow('99001', '500.00', {}, { zipScope: 'ONE', zipCode: '99901' }),
        lcspRow('99001', '550.00', {}, { zipScope: 'OTHER' }),
        lcspRow('99003', '570.00', {}, { zipScope: 'ONE', zipCode: '99903' }),
      ]),
    ];
    const at = (countyFips: string, zipCode: string | null) => look(split, { countyFips, zipCode });
    expect(at('99001', null)).toMatchObject({ reason: 'LCSP_ZIP_CODE_NEEDED' });
    expect(at('99001', '99901')).toMatchObject({ monthly: usd('500.00') });
    expect(at('99001', '99902')).toMatchObject({ monthly: usd('550.00') });
    expect(at('99003', '99999')).toMatchObject({ reason: 'LCSP_LOCATION_NOT_IN_TABLE' });
    expect(look(tables, { countyFips: '99001', zipCode: '99902' })).toMatchObject({
      monthly: usd('600.00'),
    });
  });

  it('comes from the latest table published by the cutoff', () => {
    const versions = [
      table(2026, '2025-12-10', [lcspRow('99001', '510.00')], 'second'),
      table(2026, '2025-11-01', [lcspRow('99001', '500.00')], 'first'),
      table(2026, '2025-12-10', [lcspRow('99001', '520.00')], 'reloaded'),
      table(2026, '2027-02-01', [lcspRow('99001', '590.00')], 'late'),
    ];
    const version = (by: string) => {
      const found = look(versions, undefined, by);
      return found.state === 'KNOWN' && found.source.kind === 'OFFICIAL_EMPLOYER_TABLE'
        ? found.source.tableVersionId
        : found.state;
    };
    expect(version('2025-10-01')).toBe('UNKNOWN');
    expect(version('2025-11-01')).toBe('first');
    expect(version('2027-01-01')).toBe('reloaded');
    expect(version('2027-02-01')).toBe('late');
  });
});

describe('the derived premium', () => {
  const silver = (planId: string, amount: string, extra = {}) =>
    plan([], { planId, variantId: `${planId}-01`, rates: flat(amount), ...extra });
  const at = (...variants: ReturnType<typeof silver>[]) =>
    derivedLcsp(snapshot(...variants), 40, '2027-01-01');

  it('is unknown when the cheapest plan may not be sold to the employee', () => {
    const partial = silver('B', '400.00', { partialCounty: true });
    expect(at(silver('A', '500.00'), partial)).toEqual({
      state: 'UNKNOWN',
      reason: 'PARTIAL_COUNTY',
    });
    expect(at(partial)).toEqual({ state: 'UNKNOWN', reason: 'PARTIAL_COUNTY' });
    expect(at(silver('A', '400.00'), partial)).toMatchObject({ monthly: usd('400.00') });
  });

  it('is unknown without a silver plan or a rate in effect', () => {
    expect(at(silver('A', '500.00', { metalLevel: 'Gold' }))).toMatchObject({
      reason: 'NO_SILVER_PLAN',
    });
    expect(at(silver('A', '500.00'), silver('B', '1.00', { rates: [] }))).toMatchObject({
      reason: 'RATE_NOT_FILED',
    });
    const expired = flat('1.00').map((item) => ({ ...item, expiresOn: '2026-12-31' }));
    const later = flat('1.00').map((item) => ({ ...item, effectiveOn: '2027-01-02' }));
    expect(at(silver('A', '500.00', { rates: expired }))).toMatchObject({ state: 'UNKNOWN' });
    expect(at(silver('A', '500.00', { rates: later }))).toMatchObject({ state: 'UNKNOWN' });
    const tobacco = flat('1.00').map((item) => ({ ...item, tobacco: true }));
    expect(at(silver('A', '500.00', { rates: [...tobacco, ...flat('500.00')] }))).toMatchObject({
      monthly: usd('500.00'),
    });
  });

  it('names the first plan by id when premiums are equal', () => {
    expect(at(silver('B', '500.00'), silver('A', '500.00'))).toMatchObject({
      source: { planId: 'A' },
    });
    expect(at(silver('A', '500.00'), silver('B', '500.00'))).toMatchObject({
      source: { planId: 'A' },
    });
  });
});

describe('the employee test', () => {
  it('is unknown without plan data for the month, the county or the percentage', () => {
    const outcome = (extra: Parameters<typeof ptcInput>[0]) => {
      const result = testEmployeePtcAffordability(ptcInput(extra));
      return result.status === 'INVALID' ? result : [result.outcome, result.consequence.id];
    };
    const unknown = (reason: string, component = 'lcsp') => [
      { state: 'UNKNOWN', gaps: [{ component, state: 'UNKNOWN', reason }] },
      'NOT_DETERMINED',
    ];
    expect(outcome({ snapshot: null })).toEqual(unknown('PLAN_DATA_NOT_LOADED'));
    expect(
      outcome({
        planYearStartsOn: '2027-07-01',
        monthStartsOn: '2028-01-01',
        ichraEffectiveOn: '2027-07-01',
      }),
    ).toEqual(unknown('PLAN_DATA_NOT_LOADED'));
    expect(outcome({ residence: { countyFips: '99003', zipCode: null } })).toEqual(
      unknown('COUNTY_NOT_IN_SNAPSHOT'),
    );
    expect(
      outcome({ planYearStartsOn: '2028-01-01', monthStartsOn: '2028-01-01', snapshot: null }),
    ).toEqual([
      {
        state: 'UNKNOWN',
        gaps: [
          { component: 'lcsp', state: 'UNKNOWN', reason: 'PLAN_DATA_NOT_LOADED' },
          { component: 'percentage', state: 'UNKNOWN', reason: 'PARAMETER_NOT_LOADED' },
        ],
      },
      'NOT_DETERMINED',
    ]);
  });

  it('uses the age on January 1, or when the ICHRA starts if that is later', () => {
    const age = (extra: Parameters<typeof ptcInput>[0]) => {
      const result = testEmployeePtcAffordability(
        ptcInput({ dateOfBirth: '1986-07-01', snapshot: null, ...extra }),
      );
      return result.status === 'INVALID' ? result.problems : result.stamp.age;
    };
    const basis = 'EXCHANGE_COVERAGE_START';
    expect(age({ monthStartsOn: '2027-09-01' })).toEqual({ basis, on: '2027-01-01', age: 40 });
    expect(age({ monthStartsOn: '2027-09-01', ichraEffectiveOn: '2027-08-01' })).toEqual({
      basis,
      on: '2027-08-01',
      age: 41,
    });
    expect(
      age({
        planYearStartsOn: '2027-07-01',
        ichraEffectiveOn: '2027-07-01',
        monthStartsOn: '2028-02-01',
      }),
    ).toEqual({ basis, on: '2028-01-01', age: 41 });
  });

  it('never has a negative contribution', () => {
    const result = testEmployeePtcAffordability(
      ptcInput({ selfOnlyMonthlyAllowance: usd('900.00'), annualHouseholdIncome: usd('0') }),
    );
    expect(result).toMatchObject({
      outcome: { affordableForEmployee: true, requiredContributionMonthly: 0n },
    });
  });
});

describe('the employer test', () => {
  const run = (extra: Parameters<typeof harborInput>[0]) => {
    const result = testEmployerSafeHarbor(harborInput(extra));
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    return result;
  };

  it('is unknown without the official table and never uses derived premiums', () => {
    const { outcome, stamp } = run({ tables: tables.filter((item) => item.planYear === 2027) });
    expect(outcome).toEqual({
      state: 'UNKNOWN',
      gaps: [{ component: 'lcsp', state: 'UNKNOWN', reason: 'LCSP_TABLE_NOT_LOADED' }],
    });
    expect(stamp.lcsp).toBeNull();
    expect(stamp.location.ratingArea).toBeNull();
  });

  it('covers only full-time employees of large employers', () => {
    expect(run({ fullTimeEmployee: false }).outcome).toMatchObject({
      state: 'NOT_APPLICABLE',
      reason: 'EMPLOYEE_NOT_FULL_TIME',
    });
    expect(run({ applicableLargeEmployer: false }).outcome).toMatchObject({
      state: 'NOT_APPLICABLE',
      reason: 'EMPLOYER_NOT_LARGE',
    });
  });

  it('does not support a Form W-2 result that the rule cannot give', () => {
    const proxy = {
      kind: 'FORM_W2_WAGES',
      annualWages: usd('45000.00'),
      monthsEmployed: 12,
      wages: 'PROJECTED',
      contributionConsistent: true,
    } as const;
    const reason = (extra: Parameters<typeof harborInput>[0]) => {
      const { outcome } = run(extra);
      return 'gaps' in outcome ? [outcome.state, outcome.gaps[0]?.reason] : outcome.state;
    };
    expect(reason({ proxy: { ...proxy, contributionConsistent: false } })).toEqual([
      'UNSUPPORTED',
      'W2_CONTRIBUTION_NOT_CONSISTENT',
    ]);
    const fromJuly = { planYearStartsOn: '2027-07-01', monthStartsOn: '2027-07-01' };
    expect(reason({ proxy, ...fromJuly })).toEqual(['UNSUPPORTED', 'W2_PLAN_YEAR_NOT_CALENDAR']);
    expect(run({ proxy }).stamp.safeHarbor).toMatchObject({
      wages: 'PROJECTED',
      parameterId: null,
    });
  });

  it('accepts poverty guidelines in effect within six months before the plan year', () => {
    const outcome = (guidelineYear: number, planYearStartsOn: string, region = 'CONTIGUOUS') => {
      const result = run({
        planYearStartsOn,
        monthStartsOn: planYearStartsOn,
        ichraEffectiveOn: planYearStartsOn,
        proxy: { ...povertyLine, guidelineYear, region: region as 'ALASKA' },
      }).outcome;
      return result.state === 'KNOWN'
        ? result.highestPassingContributionMonthly
        : 'gaps' in result
          ? result.gaps.map((item) => item.reason)
          : result.state;
    };
    // The 2025 guidelines were replaced on January 13, 2026.
    expect(outcome(2025, '2027-01-01')).toEqual(['POVERTY_GUIDELINE_NOT_IN_EFFECT']);
    expect(outcome(2026, '2026-01-01')).toContain('POVERTY_GUIDELINE_NOT_IN_EFFECT');
    expect(outcome(2024, '2027-01-01')).toEqual(['PARAMETER_NOT_LOADED']);
    expect(outcome(2025, '2026-07-01')).not.toContain('POVERTY_GUIDELINE_NOT_IN_EFFECT');
    expect(outcome(2025, '2026-08-01')).toContain('POVERTY_GUIDELINE_NOT_IN_EFFECT');
    // $19,950 / 12 x 10.22% = $169.9075 and $18,360 / 12 x 10.22% = $156.366.
    expect(outcome(2026, '2027-01-01', 'ALASKA')).toBe(usd('169.90'));
    expect(outcome(2026, '2027-01-01', 'HAWAII')).toBe(usd('156.36'));
  });

  it('says that an unmet safe harbor is not a payment finding', () => {
    expect(run({}).notice).toContain('does not show that');
    expect(run({}).assumptions).toEqual(['RESIDENCE_ON_FIRST_OF_MONTH']);
    expect(run({ locationBasis: 'PRIMARY_WORKSITE' }).assumptions).toEqual([
      'WORKSITE_CHANGE_DATE',
    ]);
  });
});

describe('input that cannot be read', () => {
  const problems = (result: { status: string; problems?: readonly { path: string }[] }) =>
    result.problems?.map((item) => item.path) ?? result.status;

  it.each([
    [{ monthStartsOn: '2026-12-01' }, 'monthStartsOn'],
    [{ monthStartsOn: '2028-01-01' }, 'monthStartsOn'],
    [{ monthStartsOn: '2027-01-02' }, 'monthStartsOn'],
    [{ monthStartsOn: 'January' }, 'monthStartsOn'],
    [{ planYearStartsOn: '2027-01-15' }, 'planYearStartsOn'],
    [{ planYearStartsOn: '2027-13-01' }, 'planYearStartsOn'],
    [{ selfOnlyMonthlyAllowance: -1n as never }, 'selfOnlyMonthlyAllowance'],
    [{ selfOnlyMonthlyAllowance: 1_000_000_001n as never }, 'selfOnlyMonthlyAllowance'],
    [{ dateOfBirth: '2027-02-01' }, 'dateOfBirth'],
    [{ dateOfBirth: '1896-01-01' }, 'dateOfBirth'],
    [{ dateOfBirth: '1990-02-30' }, 'dateOfBirth'],
    [{ ichraEffectiveOn: '2027-02-01' }, 'ichraEffectiveOn'],
    [{ ichraEffectiveOn: 'soon' }, 'ichraEffectiveOn'],
  ])('is refused by both determinations: %o', (extra, path) => {
    expect(problems(testEmployeePtcAffordability(ptcInput(extra)))).toEqual([path]);
    expect(problems(testEmployerSafeHarbor(harborInput(extra)))).toEqual([path]);
  });

  it('is refused by one of them', () => {
    expect(
      problems(testEmployeePtcAffordability(ptcInput({ annualHouseholdIncome: -1n as never }))),
    ).toEqual(['annualHouseholdIncome']);
    expect(
      problems(testEmployeePtcAffordability(ptcInput({ ichraEffectiveOn: '2026-12-15' }))),
    ).toEqual(['ichraEffectiveOn']);
    const wages = {
      kind: 'FORM_W2_WAGES',
      annualWages: usd('1.00'),
      wages: 'FINAL',
      contributionConsistent: true,
    } as const;
    for (const monthsEmployed of [0, 13, 1.5])
      expect(
        problems(testEmployerSafeHarbor(harborInput({ proxy: { ...wages, monthsEmployed } }))),
      ).toEqual(['monthsEmployed']);
    expect(
      problems(
        testEmployerSafeHarbor(
          harborInput({ proxy: { ...wages, monthsEmployed: 12, annualWages: -1n as never } }),
        ),
      ),
    ).toEqual(['annualWages']);
  });

  it('is refused by the net cost', () => {
    const input = {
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
    } as const;
    expect(problems(illustrateNetCost({ ...input, monthStartsOn: '2028-01-01' }))).toEqual([
      'monthStartsOn',
    ]);
    expect(problems(illustrateNetCost({ ...input, monthlyAllowance: -1n as never }))).toEqual([
      'monthlyAllowance',
      'monthlyContribution',
    ]);
    expect(illustrateNetCost({ ...input, coverageEffectiveOn: '2027-02-01' })).toEqual({
      status: 'INVALID',
      problems: [{ path: 'coverageEffectiveOn', message: 'must not be after this month' }],
    });
    const assumed = (extra: object) => {
      const result = illustrateNetCost({ ...input, ...extra });
      return result.status === 'EVALUATED' ? result.assumptions : null;
    };
    // Plan data of another year is never priced, so nothing is assumed about it.
    expect(assumed({ snapshot: { ...input.snapshot, planYear: 2026 } })).toEqual([]);
    const child = member('bo', 'CHILD', '2015-03-01');
    expect(assumed({ members: [adult, child] })).toEqual([
      'AGE_ON_EFFECTIVE_DATE',
      'CHILD_LIMIT_RELATIONSHIP',
      'PREMIUM_MONTHS',
    ]);
    const net = (extra: object) => {
      const result = illustrateNetCost({ ...input, ...extra });
      return result.status === 'EVALUATED' && 'gaps' in result.netMonthly
        ? [result.netMonthly.state, result.netMonthly.gaps[0]?.reason]
        : result.status;
    };
    expect(net({ snapshot: null })).toEqual(['UNKNOWN', 'PLAN_DATA_NOT_LOADED']);
    expect(net({ snapshot: { ...input.snapshot, planYear: 2026 } })).toEqual([
      'UNKNOWN',
      'PLAN_DATA_NOT_LOADED',
    ]);
    expect(net({ variantId: 'other' })).toEqual(['UNSUPPORTED', 'PLAN_NOT_OFFERED_IN_COUNTY']);
    expect(net({ snapshot: snapshot(plan([], { rates: [] })) })).toEqual([
      'UNSUPPORTED',
      'RATE_NOT_FILED',
    ]);
    const reduced = snapshot(plan([], { csrVariation: '87% AV Level Silver Plan' }));
    expect(net({ snapshot: reduced, variation: 'SILVER_87' })).toEqual([
      'UNSUPPORTED',
      'VARIANT_NOT_ELIGIBLE',
    ]);
    const optedOut = { snapshot: reduced, variation: 'SILVER_87', decision: 'OPTED_OUT' };
    expect(net(optedOut)).toEqual(['UNSUPPORTED', 'PTC_ESTIMATE_NOT_MODELED']);
    expect(net({ ...optedOut, affordableForEmployee: true })).toEqual([
      'UNSUPPORTED',
      'VARIANT_NOT_ELIGIBLE',
    ]);
  });
});

describe('the class rules', () => {
  const rules = (policy: IchraPolicy, members = classMembers(12), expected = 60) => {
    const result = validatePolicy(policy, members, expected);
    return result.status === 'INVALID'
      ? result.problems.map((item) => item.path)
      : result.violations.map((item) => `${item.ruleId} ${item.classId ?? ''}`.trim());
  };
  const fullTime = [{ kind: 'FULL_TIME' }] as const;

  it('cites a source for every rule, and every one blocks publishing', () => {
    for (const rule of Object.values(classRules)) {
      expect(rule.source).toMatch(/^26 CFR 54\.9802-4\([cd]\)/);
      expect(rule.severity).toBe('BLOCKING');
    }
    const result = validatePolicy(policyOf([employeeClass('all', fullTime)]), classMembers(2), 60);
    expect(result).toMatchObject({ publishable: true, minimumClassSize: 10 });
  });

  it('puts employees into classes by each permitted criterion and by its opposite', () => {
    const yes = classMember('yes', {
      seasonal: true,
      inWaitingPeriod: true,
      nonResidentAlien: true,
      temporaryPlacement: true,
      bargainingUnit: 'Unit 1',
    });
    const no = classMember('no', { fullTime: false, salaried: false, ratingArea: 'ZZ-2' });
    const criteria: Record<keyof typeof permittedCriteria, readonly [ClassCriterion, boolean]> = {
      FULL_TIME: [{ kind: 'FULL_TIME' }, true],
      PART_TIME: [{ kind: 'PART_TIME' }, false],
      SALARIED: [{ kind: 'SALARIED' }, true],
      NON_SALARIED: [{ kind: 'NON_SALARIED' }, false],
      RATING_AREA: [{ kind: 'RATING_AREA', areas: ['ZZ-1'], entireStates: false }, true],
      SEASONAL: [{ kind: 'SEASONAL' }, true],
      COLLECTIVE_BARGAINING: [{ kind: 'COLLECTIVE_BARGAINING', unit: 'Unit 1' }, true],
      WAITING_PERIOD: [{ kind: 'WAITING_PERIOD' }, true],
      NON_RESIDENT_ALIEN: [{ kind: 'NON_RESIDENT_ALIEN' }, true],
      TEMPORARY_PLACEMENT: [{ kind: 'TEMPORARY_PLACEMENT' }, true],
    };
    for (const [criterion, expected] of Object.values(criteria)) {
      const only = employeeClass('x', [criterion]);
      const opposite = employeeClass('x', [{ ...criterion, excluded: true } as ClassCriterion]);
      expect([belongsTo(only, yes), belongsTo(only, no)], criterion.kind).toEqual([
        expected,
        !expected,
      ]);
      expect([belongsTo(opposite, yes), belongsTo(opposite, no)], criterion.kind).toEqual([
        !expected,
        expected,
      ]);
    }
    const remote = classMember('remote', { ratingArea: null });
    expect(belongsTo(employeeClass('x', [criteria.RATING_AREA[0]]), remote)).toBe(false);
  });

  it('applies the minimum size only where paragraph (d)(3)(ii) does', () => {
    const area = (entireStates: boolean): ClassCriterion => ({
      kind: 'RATING_AREA',
      areas: ['ZZ-1'],
      entireStates,
    });
    const union = employeeClass(
      'union',
      [{ kind: 'COLLECTIVE_BARGAINING', unit: 'Unit 1' }],
      groupPlanOnly,
    );
    const partTime = employeeClass('part', [{ kind: 'PART_TIME' }], groupPlanOnly);
    const notFullTime = employeeClass(
      'part',
      [{ kind: 'FULL_TIME', excluded: true }],
      groupPlanOnly,
    );
    const applies = (
      criteria: EmployeeClass['criteria'],
      others: readonly EmployeeClass[],
      extra: Partial<EmployeeClass> = {},
    ) => {
      const item = employeeClass('ichra', criteria, extra);
      return minimumSizeApplies(item, [item, ...others]);
    };
    expect(applies([{ kind: 'SALARIED' }], [union])).toBe(true);
    expect(applies([{ kind: 'NON_SALARIED' }], [union])).toBe(true);
    expect(applies([{ kind: 'SALARIED' }], [])).toBe(false);
    expect(applies([{ kind: 'SALARIED' }], [{ ...union, groupPlanOffered: false }])).toBe(false);
    expect(applies([area(false)], [union])).toBe(true);
    expect(applies([area(true)], [union])).toBe(false);
    expect(applies(fullTime, [union])).toBe(false);
    expect(applies(fullTime, [partTime])).toBe(true);
    expect(applies(fullTime, [notFullTime])).toBe(true);
    expect(applies([{ kind: 'PART_TIME' }], [partTime])).toBe(false);
    expect(applies([{ kind: 'PART_TIME' }], [employeeClass('full', fullTime, groupPlanOnly)])).toBe(
      true,
    );
    expect(applies([{ kind: 'SEASONAL' }], [union])).toBe(false);
    expect(applies([{ kind: 'SEASONAL' }, area(false)], [union])).toBe(true);
    // Combined with a waiting period, one applicable class is exempt, but two are not.
    expect(applies([{ kind: 'SALARIED' }, { kind: 'WAITING_PERIOD' }], [union])).toBe(false);
    expect(applies([{ kind: 'SALARIED' }, area(false), { kind: 'WAITING_PERIOD' }], [union])).toBe(
      true,
    );
    expect(
      applies([{ kind: 'SALARIED' }, { kind: 'WAITING_PERIOD', excluded: true }], [union]),
    ).toBe(true);
    // A new-hire subclass is exempt, and so is a class that is not offered the ICHRA.
    const newHires = { groupPlanOffered: true, ichraForHiresFrom: '2027-01-01' };
    expect(applies([{ kind: 'SALARIED' }], [union], newHires)).toBe(false);
    expect(applies([{ kind: 'SALARIED' }], [union], groupPlanOnly)).toBe(false);
  });

  it('finds terms that differ inside a class', () => {
    const withTerms = (extra: Partial<EmployeeClass>) =>
      policyOf([employeeClass('all', fullTime, extra)]);
    const members = [classMember('a', { age: 30 }), classMember('b', { age: 50 })];
    const check = (extra: Partial<EmployeeClass>) => rules(withTerms(extra), members);
    expect(check({ allowances: amounts([0, 0, 300], [40, 0, 299]) })).toEqual([
      'AMOUNT_FALLS_WITH_AGE all',
    ]);
    expect(check({ allowances: amounts([31, 0, 300]) })).toEqual([
      'EMPLOYEE_WITHOUT_AMOUNT all',
      'AGE_RATIO_ABOVE_THREE all',
    ]);
    const promised = (dollars: string) => [{ employeeId: 'a', monthly: usd(dollars) }];
    expect(check({ individualAmounts: promised('300.00') })).toEqual([]);
    expect(check({ individualAmounts: promised('301.00') })).toEqual(['INDIVIDUAL_AMOUNT all']);
    const other: ClassCriterion = {
      kind: 'OTHER',
      description: 'Employees with ten years of service',
      employeeIds: ['a'],
    };
    expect(rules(policyOf([employeeClass('senior', [other])]), members)).toEqual([
      'CLASS_NOT_PERMITTED senior',
    ]);
  });

  it('compares definitions only for the classes in use', () => {
    const definitions = {
      fullTime: 'SECTION_4980H',
      partTime: 'SECTION_4980H',
      seasonal: 'SECTION_105H',
    } as const;
    const seasonal = { kind: 'SEASONAL' } as const;
    const check = (criteria: EmployeeClass['criteria'], extra: Partial<typeof definitions> = {}) =>
      rules(
        policyOf([employeeClass('all', criteria)], {
          definitions: { ...definitions, ...extra },
        }),
      );
    expect(check(fullTime)).toEqual([]);
    expect(check([seasonal])).toEqual([]);
    expect(check([...fullTime, seasonal])).toEqual(['DEFINITIONS_INCONSISTENT']);
    expect(check(fullTime, { partTime: 'SECTION_105H' } as never)).toEqual([
      'DEFINITIONS_INCONSISTENT',
    ]);
  });

  it('refuses a policy that cannot be read', () => {
    const paths = (extra: Partial<EmployeeClass>) =>
      policyProblems(policyOf([employeeClass('all', fullTime, extra)]), [classMember('a')]).map(
        (item) => item.path,
      );
    expect(paths({})).toEqual([]);
    expect(paths({ criteria: [{ kind: 'UNDER_25' } as never] })).toEqual(['classes.0.criteria']);
    expect(paths({ criteria: [] })).toEqual(['classes.0.criteria']);
    expect(paths({ allowances: [] })).toEqual(['classes.0.allowances']);
    expect(paths({ allowances: amounts([0, 0, 1], [0, 0, 2]) })).toEqual(['classes.0.allowances']);
    expect(paths({ allowances: amounts([131, 0, 1]) })).toEqual(['classes.0.allowances.0.fromAge']);
    expect(paths({ allowances: amounts([0, 0, 1], [0, 21, 1]) })).toEqual([
      'classes.0.allowances.1.dependents',
    ]);
    expect(paths({ allowances: amounts([0, 1, 1]) })).toEqual(['classes.0.allowances.0']);
    expect(paths({ allowances: [{ fromAge: 0, dependents: 0, monthly: -1n as never }] })).toEqual([
      'classes.0.allowances.0.monthly',
    ]);
    expect(paths({ ichraForHiresFrom: '2027-02-30', groupPlanOffered: true })).toEqual([
      'classes.0.ichraForHiresFrom',
    ]);
    expect(paths({ ichraForHiresFrom: '2027-01-01' })).toEqual(['classes.0.ichraForHiresFrom']);
    const amount = usd('1.00');
    expect(paths({ individualAmounts: [{ employeeId: 'z', monthly: amount }] })).toEqual([
      'classes.0.individualAmounts.0',
    ]);
    expect(paths({ individualAmounts: [{ employeeId: 'a', monthly: -1n as never }] })).toEqual([
      'classes.0.individualAmounts.0.monthly',
    ]);
    expect(
      paths({
        individualAmounts: [
          { employeeId: 'a', monthly: amount },
          { employeeId: 'a', monthly: amount },
        ],
      }),
    ).toEqual(['classes.0.individualAmounts']);

    const all = employeeClass('all', fullTime);
    expect(rules(policyOf([]))).toEqual(['classes']);
    expect(rules(policyOf([all, { ...all, criteria: [{ kind: 'PART_TIME' }] }]))).toEqual([
      'classes',
    ]);
    expect(
      rules(policyOf([all, employeeClass('b', [{ kind: 'SALARIED' }])]), classMembers(1)),
    ).toEqual(['classes']);
    expect(rules(policyOf([all]), [classMember('a', { age: -1 })])).toEqual(['members.0.age']);
    expect(rules(policyOf([all]), [classMember('a', { dependents: 21 })])).toEqual([
      'members.0.dependents',
    ]);
    expect(rules(policyOf([all]), classMembers(1), 0)).toEqual(['employeesExpected']);
  });

  it('reads the schedule at the last age and number of dependents reached', () => {
    const allowances = amounts([20, 0, 100], [20, 2, 150], [40, 0, 200]);
    const at = (age: number, dependents: number) =>
      scheduledAllowance({ allowances }, age, dependents);
    expect(at(19, 0)).toBeNull();
    expect(at(20, 1)).toBe(usd('100.00'));
    expect(at(39, 3)).toBe(usd('150.00'));
    expect(at(40, 3)).toBe(usd('200.00'));
  });
});

describe('the example workforce', () => {
  it('equals the committed file, so the generator is repeatable', () => {
    const committed = readFileSync(
      new URL('../fixtures/affordability-2027.json', import.meta.url),
      'utf8',
    );
    expect(JSON.parse(committed)).toEqual(JSON.parse(exampleFile()));
    expect(exampleWorkforce(1)).not.toEqual(exampleWorkforce(2));
  });

  it('holds only invented people in the slice counties', () => {
    const { employees, worksites, employerName } = exampleWorkforce();
    expect(employerName).toContain('(Synthetic)');
    expect(employees).toHaveLength(42);
    expect(worksites).toHaveLength(2);
    for (const { name, email, residence } of employees) {
      expect(name).toMatch(/^Employee \d{3} \(Synthetic\)$/);
      expect(email).toMatch(/^employee-\d{3}@example\.test$/);
      for (const { value } of residence) expect(counties).toContain(value.countyFips);
    }
  });

  it('has one policy without violations and one for each of five broken rules', () => {
    const found = examplePolicies.map((policy) => {
      const { violations } = assess({ policies: [{ from: '2027-01-01', value: policy }] }).policy;
      return [policy.id, [...new Set(violations.map((item) => item.ruleId))]];
    });
    expect(found).toEqual([
      ['valid', []],
      ['group-plan-and-ichra', ['GROUP_PLAN_AND_ICHRA']],
      ['age-ratio', ['AGE_RATIO_ABOVE_THREE']],
      ['class-too-small', ['CLASS_TOO_SMALL']],
      ['dependent-increase', ['DEPENDENT_INCREASE_VARIES']],
      ['individual-amount', ['INDIVIDUAL_AMOUNT']],
    ]);
  });

  it('gives each proxy and location its own result and never combines them', () => {
    const { harbors, employeePtc, netCost } = offerOf({}, 12);
    expect(harbors.map(({ stamp }) => [stamp.safeHarbor.proxy, stamp.location.basis])).toEqual(
      ['RESIDENCE', 'PRIMARY_WORKSITE'].flatMap((basis) =>
        ['FORM_W2_WAGES', 'RATE_OF_PAY_HOURLY', 'FEDERAL_POVERTY_LINE'].map((proxy) => [
          proxy,
          basis,
        ]),
      ),
    );
    expect(new Set([employeePtc.testType, first(harbors).testType, netCost?.testType]).size).toBe(
      3,
    );
  });

  it('tests the self-only amount even when dependents raise the allowance', () => {
    const workforce = change(12, {
      dependents: [
        {
          from: '2027-01-01',
          value: [{ ...adult, id: 'child', relationship: 'CHILD', dateOfBirth: '2020-01-15' }],
        },
      ],
    });
    const offer = offerOf({ workforce }, 12);
    expect([offer.selfOnlyMonthly, offer.householdMonthly]).toEqual([usd('406.77'), usd('556.77')]);
    expect(offer.employeePtc.outcome).toMatchObject({ allowanceMonthly: usd('406.77') });
    expect(first(offer.harbors).outcome).toMatchObject({ allowanceMonthly: usd('406.77') });
    // Two premiums of $640.00 less the household amount.
    expect(offer.netCost?.netMonthly).toMatchObject({ cents: usd('723.23') });
  });

  it('offers nothing to the class with a group plan or before the ICHRA takes effect', () => {
    const january = assess().employees;
    expect(find(january, 38)).toEqual({
      employeeId: 'employee-038',
      classId: 'bargaining-unit',
      offer: null,
    });
    expect(find(january, 18)).toMatchObject({ classId: null, offer: null });
    expect(find(assess({ monthStartsOn: '2027-07-01' }).employees, 18).offer).not.toBeNull();
  });

  it('marks part-time employees and small employers as outside the employer test', () => {
    const states = (extra: Partial<AssessmentInput>, number: number) =>
      new Set(offerOf(extra, number).harbors.map((item) => item.outcome.state));
    expect(states({}, 33)).toEqual(new Set(['NOT_APPLICABLE']));
    const small = { ...exampleWorkforce(), precedingYearFullTimeEquivalents: 49 };
    expect(states({ workforce: small }, 12)).toEqual(new Set(['NOT_APPLICABLE']));
    const large = { ...small, precedingYearFullTimeEquivalents: 50 };
    expect(states({ workforce: large }, 12)).toEqual(new Set(['KNOWN']));
  });

  it('refuses a workforce that cannot be read', () => {
    const paths = (extra: Partial<Employee>) => {
      const result = assessWorkforce(assessment({ workforce: change(12, extra) }));
      return result.status === 'INVALID' ? result.problems.map((item) => item.path) : [];
    };
    const at = (field: string) => `employees.11.${field}`;
    expect(paths({ id: 'employee-011' })).toEqual(['employees']);
    expect(paths({ dateOfBirth: '2030-01-01' })).toEqual([at('dateOfBirth')]);
    expect(paths({ dateOfBirth: '1896-01-01' })).toEqual([at('dateOfBirth')]);
    expect(paths({ dateOfBirth: '1896-01-02' })).toEqual([]);
    expect(paths({ dateOfBirth: '2027-01-01' })).toEqual([]);
    expect(paths({ hiredOn: 'x' })).toContain(at('hiredOn'));
    expect(paths({ ichraEffectiveOn: '2027-03-15' })).toEqual([at('ichraEffectiveOn')]);
    expect(paths({ worksite: [{ from: '2027-01-01', value: 'nowhere' }] })).toEqual([
      at('worksite'),
    ]);
    expect(paths({ decision: [] })).toEqual([at('decision')]);
    expect(paths({ decision: [{ from: '2027-02-31', value: 'ACCEPTED' }] })).toEqual([
      at('decision'),
      at('decision'),
    ]);
    const twice = { from: '2027-01-01', value: 'ACCEPTED' } as const;
    expect(paths({ decision: [twice, twice] })).toEqual([at('decision')]);
    expect(
      paths({ pay: { kind: 'HOURLY', rate: [{ from: '2027-01-01', value: -1n as never }] } }),
    ).toEqual([at('pay.0')]);
    const input = assessment();
    expect(assessWorkforce({ ...input, monthStartsOn: '2028-01-01' })).toMatchObject({
      status: 'INVALID',
      problems: [{ path: 'monthStartsOn' }],
    });
    expect(assessWorkforce({ ...input, policies: [] })).toMatchObject({
      problems: [{ path: 'policies' }],
    });
    expect(
      assessWorkforce({ ...input, workforce: { ...input.workforce, employeesExpected: 0 } }),
    ).toMatchObject({ problems: [{ path: 'employeesExpected' }] });
  });
});

describe('input cadence', () => {
  const months = Array.from(
    { length: 12 },
    (_, index) => `2027-${String(index + 1).padStart(2, '0')}-01`,
  );
  const contributions = (number: number, basis: 'RESIDENCE' | 'PRIMARY_WORKSITE', extra = {}) =>
    months.map((monthStartsOn) => {
      const [result] = offerOf({ monthStartsOn, locationBases: [basis], ...extra }, number).harbors;
      return result?.outcome.state === 'KNOWN'
        ? result.outcome.lcspMonthly
        : result?.stamp.lcsp === null
          ? 'UNKNOWN'
          : result?.outcome.state;
    });
  const until = (last: number, before: unknown, after: unknown) =>
    months.map((_, index) => (index < last ? before : after));

  it('reads a locked input once and any other input each month', () => {
    const history = [
      { from: '2026-01-01', value: 'before' },
      { from: '2027-03-01', value: 'after' },
    ];
    const period = { planYearStartsOn: '2027-01-01', monthStartsOn: '2027-03-01' };
    for (const [name, cadence] of Object.entries(inputCadence))
      expect(resolveInput(name as keyof typeof inputCadence, history, period), name).toBe(
        cadence === 'PLAN_YEAR_LOCKED' ? 'before' : 'after',
      );
  });

  it('gives the plan-year parameters the locked cadence', () => {
    for (const { id, cadence } of parameters)
      if (/^(moop|required-contribution|poverty-guideline)-/.test(id))
        expect(cadence, id).toBe('PLAN_YEAR_LOCKED');
  });

  it('keeps the look-back premium when a corrected table appears during the year', async () => {
    const input = assessment({ monthStartsOn: '2027-06-01' });
    const corrected = table(2026, '2027-02-15', [lcspRow('55025', '900.00')], 'corrected');
    const newer = table(2027, '2026-10-30', [lcspRow('55025', '800.00')]);
    const before = await resultHash(assessWorkforce(input));
    const after = assessWorkforce({ ...input, tables: [...input.tables, corrected, newer] });
    expect(await resultHash(after)).toBe(before);
  });

  it('keeps the policy when it is amended during the year', async () => {
    const input = assessment({ monthStartsOn: '2027-06-01' });
    const amended: IchraPolicy = {
      ...validPolicy,
      id: 'amended',
      classes: validPolicy.classes.map((item) => ({
        ...item,
        allowances: item.allowances.map((row) => ({ ...row, monthly: cents(row.monthly + 100n) })),
      })),
    };
    const policies = [...input.policies, { from: '2027-04-01', value: amended }];
    expect(await resultHash(assessWorkforce({ ...input, policies }))).toBe(
      await resultHash(assessWorkforce(input)),
    );
  });

  it('keeps the age and the allowance after a birthday', () => {
    const offers = months.map((monthStartsOn) => offerOf({ monthStartsOn }, 17));
    expect(new Set(offers.map((offer) => first(offer.harbors).stamp.age.age))).toEqual(
      new Set([39]),
    );
    expect(new Set(offers.map((offer) => offer.selfOnlyMonthly))).toEqual(new Set([usd('300.00')]));
  });

  it('counts a move from the next month, and only where residence matters', () => {
    // Employee 14 moves on April 15.
    const reason = offerOf({ locationBases: ['RESIDENCE'] }, 14).harbors[0]?.outcome;
    expect(reason).toMatchObject({ gaps: [{ reason: 'W2_CONTRIBUTION_NOT_CONSISTENT' }] });
    const premium = months.map((monthStartsOn) => {
      const { harbors } = offerOf({ monthStartsOn, locationBases: ['RESIDENCE'] }, 14);
      const { outcome } = harbors[1] ?? first(harbors);
      return outcome.state === 'KNOWN' ? outcome.lcspMonthly : outcome.state;
    });
    expect(premium).toEqual(until(4, usd('540.00'), usd('560.00')));
    expect(contributions(14, 'PRIMARY_WORKSITE')).toEqual(until(12, usd('540.00'), null));
  });

  it('counts a new worksite from the second month after work there begins', () => {
    // Employee 15 starts at the other site on March 10.
    const employee = exampleWorkforce().employees[14];
    if (!employee) throw new Error('No employee');
    const sites = months.map((monthStartsOn) =>
      primaryWorksite(employee, { planYearStartsOn: '2027-01-01', monthStartsOn }),
    );
    expect(sites).toEqual(until(4, 'site-madison', 'site-janesville'));
    const assigned = { worksite: [...employee.worksite, { from: '2027-12-01', value: null }] };
    expect(
      primaryWorksite(assigned, { planYearStartsOn: '2028-01-01', monthStartsOn: '2028-01-01' }),
    ).toBeNull();
  });

  it('counts a lower hourly rate in the month in which it begins', () => {
    const limits = months.map((monthStartsOn) => {
      const outcome = offerOf({ monthStartsOn, locationBases: ['RESIDENCE'] }, 16).harbors[1]
        ?.outcome;
      return outcome?.state === 'KNOWN'
        ? outcome.highestPassingContributionMonthly
        : outcome?.state;
    });
    // 130 x $26.00 x 10.22% = $345.436 and 130 x $19.00 x 10.22% = $252.434. June has both rates.
    expect(limits).toEqual(until(5, usd('345.43'), usd('252.43')));
  });

  it('stops supporting the salaried safe harbor once the salary falls', () => {
    const states = months.map(
      (monthStartsOn) =>
        offerOf({ monthStartsOn, locationBases: ['RESIDENCE'] }, 3).harbors[1]?.outcome.state,
    );
    expect(states).toEqual(until(8, 'KNOWN', 'UNSUPPORTED'));
  });

  it('lets household income change the employee test and nothing else', () => {
    // Employee 5 has $84,000 of household income until August, then $40,000.
    const offers = months.map((monthStartsOn) => offerOf({ monthStartsOn }, 5));
    const limit = offers.map(({ employeePtc: { outcome } }) =>
      outcome.state === 'KNOWN' ? outcome.highestPassingContributionMonthly : outcome.state,
    );
    expect(limit).toEqual(until(7, usd('715.40'), usd('340.66')));
    const others = offers.map(({ harbors, netCost }) => [
      harbors.map((item) => item.outcome),
      netCost?.netMonthly,
    ]);
    for (const item of others) expect(item).toEqual(others[0]);
  });
});

describe('details of the results', () => {
  const evaluated = <T extends { status: string }>(result: T) => {
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result));
    return result as Exclude<T, { status: 'INVALID' }>;
  };
  const percentage = {
    parameterId: 'required-contribution-2027',
    value: '511/5000',
    source: expect.stringContaining('Rev. Proc. 2026-26') as string,
  };
  const versions = {
    engineVersion,
    parameterVersion,
    planYearStartsOn: '2027-01-01',
    effectiveFrom: '2027-01-01',
    effectiveTo: '2027-01-31',
  };

  it('gives the whole employee result', () => {
    // $60,000 x 10.22% / 12 = $511.00.
    expect(testEmployeePtcAffordability(ptcInput())).toEqual({
      status: 'EVALUATED',
      testType: 'EMPLOYEE_PREMIUM_TAX_CREDIT',
      label: 'Estimate from synthetic household data',
      employeeId: 'ana',
      outcome: {
        state: 'KNOWN',
        affordableForEmployee: true,
        lcspMonthly: usd('511.20'),
        allowanceMonthly: usd('300.00'),
        requiredContributionMonthly: usd('211.20'),
        limitMonthlyExact: '51100/1',
        highestPassingContributionMonthly: usd('511.00'),
      },
      consequence: { id: 'BARRED_BY_AFFORDABILITY', ...ptcConsequences.BARRED_BY_AFFORDABILITY },
      premiumTaxCredit: {
        state: 'UNSUPPORTED',
        gaps: [
          {
            component: 'premiumTaxCredit',
            state: 'UNSUPPORTED',
            reason: 'PTC_ESTIMATE_NOT_MODELED',
          },
        ],
      },
      assumptions: ['PTC_AGE_DATE', 'PTC_LCSP_IN_COUNTY', 'RESIDENCE_ON_FIRST_OF_MONTH'],
      stamp: {
        ...versions,
        lcsp: {
          kind: 'DERIVED_FROM_PLAN_DATA',
          label: 'derived from Exchange PUFs',
          datasetVersionId: snapshot(plan([])).datasetVersionId,
          planYear: 2027,
          planId: '90001ZZ0010001',
        },
        percentage,
        location: { basis: 'RESIDENCE', countyFips: '99001', zipCode: null, ratingArea: 1 },
        age: { basis: 'EXCHANGE_COVERAGE_START', on: '2027-01-01', age: 40 },
        incomeMeasure: 'HOUSEHOLD_INCOME',
        safeHarbor: 'NONE',
        source: '26 CFR 1.36B-2(c)(5)',
      },
    });
  });

  it('gives the whole employer result', () => {
    const result = testEmployerSafeHarbor(
      harborInput({ locationBasis: 'PRIMARY_WORKSITE', proxy: povertyLine }),
    );
    // $15,960 / 12 x 10.22% = $135.926.
    expect(result).toEqual({
      status: 'EVALUATED',
      testType: 'EMPLOYER_SAFE_HARBOR',
      label: 'Estimate from synthetic workforce data',
      employeeId: 'ana',
      outcome: {
        state: 'KNOWN',
        safeHarborMet: false,
        lcspMonthly: usd('650.00'),
        allowanceMonthly: usd('200.00'),
        requiredContributionMonthly: usd('450.00'),
        limitMonthlyExact: '67963/5',
        highestPassingContributionMonthly: usd('135.92'),
      },
      notice: safeHarborNotice,
      assumptions: ['WORKSITE_CHANGE_DATE'],
      stamp: {
        ...versions,
        lcsp: {
          kind: 'OFFICIAL_EMPLOYER_TABLE',
          label: 'CMS employer lowest-cost silver plan look-up table',
          tableVersionId: 'v2026',
          planYear: 2026,
          ratesAsOf: '2025-12-10',
          publishedOn: '2025-12-10',
          contentSha256: 'c'.repeat(64),
          planId: '90001ZZ0010001',
        },
        percentage,
        location: { basis: 'PRIMARY_WORKSITE', countyFips: '99003', zipCode: null, ratingArea: 2 },
        age: { basis: 'FIRST_DAY_OF_PLAN_YEAR', on: '2027-01-01', age: 40 },
        lookBack: { basis: 'LOOK_BACK_MONTH', premiumMonth: '2026-01-01' },
        safeHarbor: {
          proxy: 'FEDERAL_POVERTY_LINE',
          parameterId: 'poverty-guideline-contiguous-2026',
          wages: null,
          source: incomeProxySources.FEDERAL_POVERTY_LINE,
        },
        source: 'Proposed 26 CFR 54.4980H-5(f), 84 FR 51471',
      },
    });
  });

  it('gives the whole net cost for coverage from July', () => {
    const july = { ...dates, monthStartsOn: '2027-07-01' };
    const result = illustrateNetCost({
      ...july,
      employeeId: 'ana',
      variantId: '90001ZZ0010001-01',
      members: [{ ...adult, usesTobacco: true }],
      coverageEffectiveOn: '2027-07-01',
      monthlyAllowance: usd('100.00'),
      decision: 'ACCEPTED',
      affordableForEmployee: null,
      variation: null,
      snapshot: snapshot(plan([], { rates: flat('500.00') })),
    });
    expect(result).toEqual({
      status: 'EVALUATED',
      testType: 'ILLUSTRATIVE_NET_COST',
      label: 'Illustration only. This is not an affordability determination.',
      employeeId: 'ana',
      variantId: '90001ZZ0010001-01',
      decision: 'ACCEPTED',
      grossMonthly: { state: 'KNOWN', cents: usd('500.00') },
      allowanceUsedMonthly: { state: 'KNOWN', cents: usd('100.00') },
      netMonthly: { state: 'KNOWN', cents: usd('400.00') },
      netAnnual: { state: 'KNOWN', cents: usd('2400.00') },
      monthsInAnnual: 6,
      assumptions: ['AGE_ON_EFFECTIVE_DATE', 'PREMIUM_MONTHS', 'TOBACCO_LEGAL_AGE'],
      stamp: {
        ...versions,
        effectiveFrom: '2027-07-01',
        effectiveTo: '2027-07-31',
        datasetVersionId: snapshot(plan([])).datasetVersionId,
        dataLabel: 'derived from Exchange PUFs',
        countyFips: '99001',
        ratingArea: 1,
        ageOn: '2027-07-01',
        lcsp: 'NOT_USED',
        percentage: 'NOT_USED',
        safeHarbor: 'NONE',
      },
    });
  });

  it('names only the missing percentage when everything else is known', () => {
    const year = {
      planYearStartsOn: '2028-01-01',
      monthStartsOn: '2028-01-01',
      ichraEffectiveOn: '2028-01-01',
    };
    const gap = { component: 'percentage', state: 'UNKNOWN', reason: 'PARAMETER_NOT_LOADED' };
    const rates = flat('500.00').map((item) => ({ ...item, expiresOn: '2028-12-31' }));
    const own = testEmployeePtcAffordability(
      ptcInput({ ...year, snapshot: { ...snapshot(plan([], { rates })), planYear: 2028 } }),
    );
    const harbor = testEmployerSafeHarbor(harborInput(year));
    for (const result of [evaluated(own), evaluated(harbor)]) {
      expect(result.outcome).toEqual({ state: 'UNKNOWN', gaps: [gap] });
      expect(result.stamp.percentage).toBeNull();
      expect(result.stamp.lcsp).not.toBeNull();
    }
    const reduced = { ...harborInput().proxy, salaryReduced: true } as IncomeProxy;
    expect(
      evaluated(testEmployerSafeHarbor(harborInput({ ...year, proxy: reduced }))),
    ).toMatchObject({
      outcome: {
        state: 'UNSUPPORTED',
        gaps: [gap, { component: 'incomeProxy', state: 'UNSUPPORTED', reason: 'SALARY_REDUCED' }],
      },
      stamp: { safeHarbor: { parameterId: null } },
    });
    const { outcome } = evaluated(
      testEmployerSafeHarbor(harborInput({ proxy: { ...povertyLine, guidelineYear: 2024 } })),
    );
    expect(outcome).toEqual({
      state: 'UNKNOWN',
      gaps: [{ component: 'incomeProxy', state: 'UNKNOWN', reason: 'PARAMETER_NOT_LOADED' }],
    });
  });

  it('cites the rule when a safe harbor does not apply', () => {
    const source = (extra: Parameters<typeof harborInput>[0]) =>
      evaluated(testEmployerSafeHarbor(harborInput(extra))).outcome;
    expect(source({ fullTimeEmployee: false })).toMatchObject({
      source: 'Proposed 26 CFR 54.4980H-5(f)(2)',
    });
    expect(source({ applicableLargeEmployer: false })).toMatchObject({
      source: 'Proposed 26 CFR 54.4980H-5(f)(2); 26 CFR 54.4980H-1(a)(4)',
    });
  });

  it('accepts the smallest and largest inputs in range', () => {
    const largest = cents(1_000_000_000n);
    for (const dateOfBirth of ['2027-01-01', '1896-06-15']) {
      evaluated(testEmployeePtcAffordability(ptcInput({ dateOfBirth })));
      evaluated(testEmployerSafeHarbor(harborInput({ dateOfBirth })));
    }
    evaluated(testEmployeePtcAffordability(ptcInput({ annualHouseholdIncome: largest })));
    for (const monthsEmployed of [1, 12]) {
      const proxy = {
        kind: 'FORM_W2_WAGES',
        annualWages: usd('12000.00'),
        monthsEmployed,
        wages: 'FINAL',
        contributionConsistent: true,
      } as const;
      // $12,000 over one month allows $1,226.40, and over twelve $102.20.
      expect(evaluated(testEmployerSafeHarbor(harborInput({ proxy }))).outcome).toMatchObject({
        highestPassingContributionMonthly: usd(monthsEmployed === 1 ? '1226.40' : '102.20'),
      });
    }
    expect(
      policyProblems(policyOf([employeeClass('all', [{ kind: 'FULL_TIME' }])]), [
        classMember('old', { age: 130, dependents: 20 }),
      ]),
    ).toEqual([]);
  });

  it('reads the official table and the plan data whatever their order', () => {
    const at = { countyFips: '99001', zipCode: '00002' };
    const read = (list: readonly OfficialLcspTable[]) => {
      const found = officialLcsp(list, 2026, '2027-01-01', at, 40);
      return found.state === 'KNOWN' ? found.monthly : found.reason;
    };
    const older = table(2026, '2025-12-10', [lcspRow('99001', '600.00')], 'older');
    const zip = (zipCode: string, amount: string) =>
      lcspRow('99001', amount, {}, { zipScope: 'ONE', zipCode });
    const newer = table(2026, '2026-02-10', [zip('00001', '700.00'), zip('00002', '710.00')], 'n');
    expect([read([older, newer]), read([newer, older])]).toEqual([usd('710.00'), usd('710.00')]);

    const same = ['90001ZZ0010001', '90001ZZ0010002'].map((planId) =>
      plan([], { planId, variantId: `${planId}-01`, rates: flat('500.00') }),
    );
    for (const list of [same, same.toReversed()]) {
      const found = derivedLcsp(snapshot(...list), 40, '2027-01-01');
      expect(found.state === 'KNOWN' && found.source.planId).toBe('90001ZZ0010001');
    }
    const priced = (planId: string, amount: string) =>
      plan([], { planId, variantId: `${planId}-01`, rates: flat(amount) });
    const dearer = [priced('90001ZZ0010002', '500.00'), priced('90001ZZ0010001', '501.00')];
    for (const list of [dearer, dearer.toReversed()])
      expect(derivedLcsp(snapshot(...list), 40, '2027-01-01')).toMatchObject({
        monthly: usd('500.00'),
        source: { planId: '90001ZZ0010002' },
      });
    const lastDay = flat('500.00').map((item) => ({ ...item, expiresOn: '2027-03-01' }));
    const until = snapshot(plan([], { rates: lastDay }));
    expect(derivedLcsp(until, 40, '2027-03-01').state).toBe('KNOWN');
    expect(derivedLcsp(until, 40, '2027-04-01').state).toBe('UNKNOWN');
  });
});

describe('details of the class rules', () => {
  const fullTime = [{ kind: 'FULL_TIME' }] as const;
  const violations = (policy: IchraPolicy, members: readonly ClassMember[], expected = 60) => {
    const result = validatePolicy(policy, members, expected);
    if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
    return result.violations.map(({ ruleId, detail, employeeIds }) => [
      ruleId,
      detail,
      employeeIds,
    ]);
  };
  const one = (extra: Partial<EmployeeClass>, criteria: EmployeeClass['criteria'] = fullTime) =>
    policyOf([employeeClass('all', criteria, extra)]);
  const a = classMember('a', { age: 30 });
  const b = classMember('b', { age: 50 });
  const c = classMember('c', { age: 64, dependents: 2 });

  it('tells employees apart by one attribute at a time', () => {
    const flags = {
      SEASONAL: 'seasonal',
      WAITING_PERIOD: 'inWaitingPeriod',
      NON_RESIDENT_ALIEN: 'nonResidentAlien',
      TEMPORARY_PLACEMENT: 'temporaryPlacement',
    } as const;
    for (const [kind, flag] of Object.entries(flags))
      for (const other of Object.values(flags))
        expect(
          belongsTo(
            employeeClass('x', [{ kind: kind as keyof typeof flags }]),
            classMember('m', { [other]: true }),
          ),
          `${kind} ${other}`,
        ).toBe(flag === other);
    const chosen = employeeClass('x', [
      { kind: 'OTHER', description: 'chosen', employeeIds: ['a'] },
    ]);
    expect([belongsTo(chosen, a), belongsTo(chosen, b)]).toEqual([true, false]);
  });

  it('states what is wrong and names the employees affected', () => {
    const ratio = { allowances: amounts([0, 0, 300], [40, 0, 900], [60, 0, 901]) };
    expect(violations(one(ratio), [a, b, c])).toEqual([
      ['AGE_RATIO_ABOVE_THREE', '90100 cents at age 64, 30000 cents at age 30', ['c']],
    ]);
    expect(violations(one({ allowances: amounts([31, 0, 300]) }), [a, b])).toEqual([
      ['EMPLOYEE_WITHOUT_AMOUNT', 'the schedule starts at age 31', ['a']],
      ['AGE_RATIO_ABOVE_THREE', '30000 cents at age 50, 0 cents at age 30', ['b']],
    ]);
    expect(violations(one({ groupPlanOffered: true }), [a, b])).toEqual([
      ['GROUP_PLAN_AND_ICHRA', 'both are offered to the class', ['a', 'b']],
    ]);
    const small = policyOf([
      employeeClass('all', fullTime),
      employeeClass('part', [{ kind: 'PART_TIME' }], groupPlanOnly),
    ]);
    expect(violations(small, [a, b])).toEqual([
      ['CLASS_TOO_SMALL', '2 employees, at least 10 needed', ['a', 'b']],
    ]);
    expect(validatePolicy(one({}), [a], 60)).toMatchObject({
      status: 'VALIDATED',
      publishable: true,
      assumptions: ['AGE_RATIO_OF_EMPLOYEES_OFFERED'],
    });
    expect(validatePolicy(one({ groupPlanOffered: true }), [a], 60)).toMatchObject({
      publishable: false,
    });
    expect(validatePolicy(one({}), [a], 1)).toMatchObject({ status: 'VALIDATED' });
  });

  it('reads schedules in any order and checks every age and number of dependents', () => {
    expect(violations(one({ allowances: amounts([40, 0, 400], [0, 0, 300]) }), [a, b])).toEqual([]);
    expect(violations(one({ allowances: amounts([40, 0, 299], [21, 0, 300]) }), [a, b])).toEqual([
      ['AMOUNT_FALLS_WITH_AGE', 'a higher age has a lower amount', ['a', 'b']],
    ]);
    const rising = amounts([0, 2, 500], [0, 0, 300], [0, 1, 400]);
    expect(violations(one({ allowances: rising }), [a, c])).toEqual([]);
    // Two dependents add less than one, and only from age 40.
    const falling = [...rising, ...amounts([40, 0, 300], [40, 1, 500], [40, 2, 400])];
    expect(violations(one({ allowances: falling }), [a, c])).toEqual([
      ['AMOUNT_FALLS_WITH_DEPENDENTS', 'more dependents have a lower amount', ['a', 'c']],
      ['DEPENDENT_INCREASE_VARIES', 'the increase for dependents differs by age', ['c']],
    ]);
  });

  it('compares a promised amount only with the schedule of that employee', () => {
    const allowances = amounts([0, 0, 300], [40, 0, 400]);
    const promised = (employeeId: string) => ({
      allowances,
      individualAmounts: [{ employeeId, monthly: usd('300.00') }],
    });
    expect(violations(one(promised('a')), [a, b])).toEqual([]);
    expect(violations(one(promised('b')), [a, b])).toEqual([
      ['INDIVIDUAL_AMOUNT', 'an amount differs from the schedule', ['b']],
    ]);
  });

  it('applies the terms of a new-hire subclass only to the new hires', () => {
    const newHires = (from: string, allowances = amounts([0, 0, 300], [60, 0, 1000])) =>
      one({ groupPlanOffered: true, ichraForHiresFrom: from, allowances });
    const hired = (id: string, hiredOn: string, age: number) => classMember(id, { hiredOn, age });
    const members = [hired('old', '2019-12-31', 64), hired('new', '2020-01-01', 30)];
    expect(violations(newHires('2020-01-01'), members)).toEqual([]);
    expect(violations(newHires('2019-12-31', amounts([0, 0, 300])), members)).toEqual([
      ['HIRE_DATE_BEFORE_2020', '2019-12-31', ['old', 'new']],
    ]);
  });

  it('ignores the terms of a class that is not offered the ICHRA', () => {
    const terms = { allowances: amounts([0, 0, 300], [40, 0, 200]) };
    expect(violations(one({ ...groupPlanOnly, ...terms }), [a, b])).toEqual([]);
  });

  it('compares definitions when only some classes use them', () => {
    const definitions = {
      fullTime: 'SECTION_105H',
      partTime: 'SECTION_4980H',
      seasonal: 'SECTION_4980H',
    } as const;
    const union = employeeClass('union', [{ kind: 'COLLECTIVE_BARGAINING', unit: 'Unit 1' }]);
    const partTime = employeeClass('part', [{ kind: 'PART_TIME' }]);
    expect(violations(policyOf([partTime, union], { definitions }), [a])).toEqual([
      [
        'DEFINITIONS_INCONSISTENT',
        'full-time SECTION_105H, part-time SECTION_4980H, seasonal SECTION_4980H',
        ['a'],
      ],
    ]);
  });

  it('looks at every class with a group plan for the minimum size', () => {
    const union = employeeClass(
      'union',
      [{ kind: 'COLLECTIVE_BARGAINING', unit: 'Unit 1' }],
      groupPlanOnly,
    );
    const partTime = employeeClass('part', [{ kind: 'PART_TIME' }], groupPlanOnly);
    const applies = (item: EmployeeClass, ...others: EmployeeClass[]) =>
      minimumSizeApplies(item, [item, ...others]);
    expect(applies(employeeClass('full', fullTime), union, partTime)).toBe(true);
    // A class without a working-time criterion is not the opposite of a full-time one.
    const full = employeeClass('full', fullTime, groupPlanOnly);
    expect(applies(employeeClass('seasonal', [{ kind: 'SEASONAL' }]), full)).toBe(false);
    // The group plan must go to another class.
    const both = employeeClass('x', [{ kind: 'SALARIED' }], { groupPlanOffered: true });
    expect(applies(both)).toBe(false);
  });

  it('refuses amounts that no employee alone could receive, and repeated promises', () => {
    const paths = (extra: Partial<EmployeeClass>) =>
      policyProblems(one(extra), [a, b]).map((item) => item.path);
    expect(paths({ allowances: amounts([0, 0, 300], [40, 1, 400]) })).toEqual([
      'classes.0.allowances.1',
    ]);
    const promise = { employeeId: 'a', monthly: usd('300.00') };
    expect(paths({ individualAmounts: [promise, promise] })).toEqual([
      'classes.0.individualAmounts',
    ]);
    expect(paths({ individualAmounts: [promise, { ...promise, employeeId: 'b' }] })).toEqual([]);
  });
});

describe('details of the workforce', () => {
  const january = { planYearStartsOn: '2027-01-01', monthStartsOn: '2027-01-01' };
  const withClass = (id: string, extra: Partial<EmployeeClass>): AssessmentInput['policies'] => [
    {
      from: '2027-01-01',
      value: {
        ...validPolicy,
        classes: validPolicy.classes.map((item) => (item.id === id ? { ...item, ...extra } : item)),
      },
    },
  ];

  it('counts a site at once when it is the first or was assigned by the plan year', () => {
    const first = { from: '2027-03-10', value: 'late' };
    expect(
      primaryWorksite({ worksite: [first] }, { ...january, monthStartsOn: '2027-04-01' }),
    ).toBe('late');
    const moved = [
      { from: '2026-01-01', value: 'before' },
      { from: '2027-01-01', value: 'after' },
    ];
    expect(primaryWorksite({ worksite: moved }, january)).toBe('after');
  });

  it('uses the site where each employee works', () => {
    const premium = (number: number) =>
      offerOf({ locationBases: ['PRIMARY_WORKSITE'] }, number).harbors[1]?.outcome;
    expect(premium(12)).toMatchObject({ lcspMonthly: usd('540.00') });
    expect(premium(23)).toMatchObject({ lcspMonthly: usd('560.00') });
  });

  it('takes the lowest hourly rate of the month and no rate from before it', () => {
    const limit = (...rate: readonly (readonly [string, string])[]) => {
      const pay = {
        kind: 'HOURLY',
        rate: rate.map(([from, amount]) => ({ from, value: usd(amount) })),
      } as const;
      const outcome = offerOf({ workforce: change(12, { pay }), locationBases: ['RESIDENCE'] }, 12)
        .harbors[1]?.outcome;
      return outcome?.state === 'KNOWN' ? outcome.highestPassingContributionMonthly : outcome;
    };
    // 130 x $20.00 x 10.22% = $265.72 and 130 x $15.00 x 10.22% = $199.29.
    expect(limit(['2026-01-01', '10.00'], ['2027-01-01', '20.00'])).toBe(usd('265.72'));
    expect(limit(['2027-01-01', '20.00'], ['2027-01-10', '15.00'], ['2027-01-20', '30.00'])).toBe(
      usd('199.29'),
    );
    expect(limit(['2027-01-01', '20.00'], ['2027-02-01', '15.00'])).toBe(usd('265.72'));
  });

  it('checks the class rules for someone hired on the first day', () => {
    const policies = [{ from: '2027-01-01', value: examplePolicies[1] ?? validPolicy }];
    const { policy } = assess({ policies, workforce: change(12, { hiredOn: '2027-01-01' }) });
    expect(policy.violations.flatMap((item) => item.employeeIds)).toEqual(
      assess({ policies }).policy.violations.flatMap((item) => item.employeeIds),
    );
  });

  it('offers nothing without an amount or to a class with only a group plan', () => {
    const late = withClass('hourly-madison', { allowances: amounts([60, 0, 300]) });
    expect(find(assess({ policies: late }).employees, 12)).toMatchObject({
      classId: 'hourly-madison',
      offer: null,
    });
    const listed = withClass('bargaining-unit', { allowances: amounts([0, 0, 300]) });
    expect(find(assess({ policies: listed }).employees, 38).offer).toBeNull();
  });

  it('uses an amount promised to one employee', () => {
    const promised = withClass('hourly-madison', {
      individualAmounts: [{ employeeId: employeeId(12), monthly: usd('123.00') }],
    });
    expect(offerOf({ policies: promised }, 12).selfOnlyMonthly).toBe(usd('123.00'));
    expect(offerOf({ policies: promised }, 13).selfOnlyMonthly).toBe(
      offerOf({}, 13).selfOnlyMonthly,
    );
  });

  it('passes on the decision and the plan data of the year', () => {
    const decided = (value: 'ACCEPTED' | 'OPTED_OUT') =>
      offerOf({ workforce: change(12, { decision: [{ from: '2027-01-01', value }] }) }, 12);
    expect(decided('ACCEPTED').employeePtc.consequence.id).toBe('BARRED_BY_ACCEPTANCE');
    const optedOut = decided('OPTED_OUT');
    expect(optedOut.netCost?.decision).toBe('OPTED_OUT');
    const { employeePtc, netCost } = optedOut;
    expect(employeePtc.outcome).toMatchObject({ affordableForEmployee: true });
    if (!netCost) throw new Error('Expected a net cost');
    expect(netCost.netMonthly).toEqual(netCost.grossMonthly);
    const { snapshots } = assessment();
    const earlier = snapshots.map((item) => ({ ...item, planYear: 2026 }));
    expect(offerOf({ snapshots: [...earlier, ...snapshots] }, 12).employeePtc.outcome.state).toBe(
      'KNOWN',
    );
  });

  it('ignores months in which the safe harbors do not apply when wages are used', () => {
    const [current] = exampleWorkforce().employees[11]?.employment ?? [];
    if (!current) throw new Error('No employment');
    const employment = [
      { ...current, value: { ...current.value, fullTime: false } },
      { from: '2027-03-01', value: { ...current.value, fullTime: true } },
    ];
    const policies = withClass('hourly-madison', {});
    const { offer } = find(
      assess({ workforce: change(12, { employment }), policies, monthStartsOn: '2027-06-01' })
        .employees,
      12,
    );
    expect(offer?.employerSafeHarbors[0]).toMatchObject({ outcome: { state: 'KNOWN' } });
  });

  it('starts a new calendar year of coverage within a plan year', () => {
    const workforce = { ...exampleWorkforce(), planYearStartsOn: '2027-07-01' };
    const { netCost } = offerOf({ workforce, monthStartsOn: '2028-02-01' }, 12);
    expect(netCost?.stamp.ageOn).toBe('2028-01-01');
    expect(netCost?.netMonthly.state).toBe('UNKNOWN');
  });

  it('checks every site of an employee', () => {
    const worksite = [
      { from: '2027-01-01', value: 'site-madison' },
      { from: '2027-05-01', value: 'nowhere' },
    ];
    expect(assessWorkforce(assessment({ workforce: change(12, { worksite }) }))).toMatchObject({
      problems: [{ path: 'employees.11.worksite' }],
    });
  });
});
