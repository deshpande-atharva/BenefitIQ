import { rational } from '@benefitiq/domain';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { examplePolicies, exampleWorkforce } from '../fixtures/affordability.ts';
import { resultHash } from '../hash/sha256.ts';
import {
  assessEmployer,
  assessWorkforce,
  compare,
  compareForEmployee,
  declaredMultipliers,
  employeeTest,
  employerRecordOf,
  evaluateForEmployee,
  fromExactJson,
  multiplierText,
  netCostOf,
  offerIn,
  ownInputs,
  scenarioLibrary,
  testEmployeePtcAffordability,
  toExactJson,
  validateForEmployer,
  type ComparisonChoices,
  type Employee,
  type EmployerInput,
  type MonthlyOffer,
  type OwnInputs,
  type OwnRecord,
} from '../src/index.ts';
import { ptcInput, tables } from './support/affordability.ts';
import { adult, plan, snapshot, usd } from './support/fixtures.ts';

const [valid] = examplePolicies;
if (!valid) throw new Error('no policy');
const january = '2027-01-01';
const locationBases = ['RESIDENCE', 'PRIMARY_WORKSITE'] as const;

const employerInput = (monthStartsOn = january): EmployerInput => {
  const workforce = exampleWorkforce();
  return {
    employer: { ...workforce, employees: workforce.employees.map(employerRecordOf) },
    policies: [{ from: '2026-01-01', value: valid }],
    monthStartsOn,
    lookBack: 'LOOK_BACK_MONTH',
    locationBases,
    tables,
  };
};

describe('what an employer can compute', () => {
  it('equals the employer part of the full assessment', () => {
    for (const month of [january, '2027-05-01', '2027-07-01']) {
      const full = assessWorkforce({
        ...employerInput(month),
        workforce: exampleWorkforce(),
        snapshots: [],
      });
      const own = assessEmployer(employerInput(month));
      if (full.status === 'INVALID' || own.status === 'INVALID') throw new Error('invalid');
      expect(own.policy).toEqual(full.policy);
      expect(own.employees.map(({ offer }) => offer?.employerSafeHarbors ?? null)).toEqual(
        full.employees.map(({ offer }) => offer?.employerSafeHarbors ?? null),
      );
    }
  });

  it('takes records without any field that only the employee knows', () => {
    const [employee] = exampleWorkforce().employees;
    if (!employee) throw new Error('no employee');
    expect(Object.keys(employerRecordOf(employee)).sort()).toEqual([
      'dateOfBirth',
      'dependentCount',
      'employment',
      'hiredOn',
      'homeOfRecord',
      'ichraEffectiveOn',
      'id',
      'pay',
      'w2',
      'worksite',
    ]);
  });

  it('validates a policy the same way with or without a month', () => {
    const { employer } = employerInput();
    const result = assessEmployer(employerInput());
    expect(result).toMatchObject({ policy: validateForEmployer(valid, employer) });
    const [, broken] = examplePolicies;
    if (!broken) throw new Error('no policy');
    expect(validateForEmployer(broken, employer)).toMatchObject({ publishable: false });
  });

  it('checks the class rules without anyone hired after the first day', () => {
    const { employer } = employerInput();
    const affected = (employees: typeof employer.employees) =>
      examplePolicies.slice(1).flatMap((policy) => {
        const result = validateForEmployer(policy, { ...employer, employees });
        if (result.status === 'INVALID') throw new Error('invalid');
        return result.violations.flatMap(({ employeeIds }) => employeeIds);
      });
    const [id] = affected(employer.employees);
    expect(id).toBeDefined();
    const later = employer.employees.map((employee) =>
      employee.id === id ? { ...employee, hiredOn: '2027-03-01' } : employee,
    );
    expect(affected(later)).not.toContain(id);
  });

  it('names the field of an incomplete record', () => {
    const input = employerInput();
    const [first, ...others] = input.employer.employees;
    if (!first) throw new Error('no employee');
    const run = (change: Partial<typeof first>) =>
      assessEmployer({
        ...input,
        employer: { ...input.employer, employees: [{ ...first, ...change }, ...others] },
      });
    const problem = (path: string) => ({ status: 'INVALID', problems: [{ path }] });
    expect(run({ dependentCount: [] })).toMatchObject(problem('employees.0.dependentCount'));
    expect(run({ homeOfRecord: [] })).toMatchObject(problem('employees.0.homeOfRecord'));
    const workforce = exampleWorkforce();
    expect(
      assessWorkforce({
        ...input,
        workforce: {
          ...workforce,
          employees: workforce.employees.map((item, index): Employee =>
            index === 0 ? { ...item, dependents: [], residence: [], householdIncome: [] } : item,
          ),
        },
        snapshots: [],
      }),
    ).toMatchObject({
      problems: [
        { path: 'employees.0.dependents' },
        { path: 'employees.0.residence' },
        { path: 'employees.0.householdIncome' },
      ],
    });
  });
});

describe('the offer to one employee', () => {
  const site = { planYearStartsOn: january, worksites: exampleWorkforce().worksites };
  const record = (number: number) => {
    const employee = exampleWorkforce().employees[number - 1];
    if (!employee) throw new Error('no employee');
    return employerRecordOf(employee);
  };

  it('follows the class, the age and the dependents on record', () => {
    expect(offerIn(valid, record(12), site, january)).toMatchObject({
      classId: 'hourly-madison',
      offer: {
        selfOnlyMonthly: usd('406.77'),
        householdMonthly: usd('406.77'),
        ichraEffectiveOn: january,
        home: { countyFips: '55025' },
        worksite: { name: 'Madison site (Synthetic)' },
      },
    });
    const two = { ...record(12), dependentCount: [{ from: january, value: 2 }] };
    expect(offerIn(valid, two, site, january)?.offer).toMatchObject({
      selfOnlyMonthly: usd('406.77'),
      householdMonthly: usd('706.77'),
    });
  });

  it('is absent before it takes effect, and for a class with a group plan', () => {
    expect(offerIn(valid, record(18), site, '2027-06-01')).toBeNull();
    expect(offerIn(valid, record(18), site, '2027-07-01')?.offer).not.toBeNull();
    expect(offerIn(valid, record(42), site, january)).toEqual({
      classId: 'bargaining-unit',
      offer: null,
    });
  });
});

const offer: MonthlyOffer = {
  employeeId: 'ana',
  dateOfBirth: '1986-06-15',
  period: { planYearStartsOn: january, monthStartsOn: '2027-03-01' },
  member: {
    id: 'ana',
    hiredOn: '2020-01-01',
    age: 40,
    dependents: 0,
    fullTime: true,
    salaried: true,
    seasonal: false,
    inWaitingPeriod: false,
    nonResidentAlien: false,
    temporaryPlacement: false,
    bargainingUnit: null,
    ratingArea: null,
  },
  home: { countyFips: '99001', zipCode: null },
  worksite: null,
  selfOnlyMonthly: usd('300'),
  householdMonthly: usd('300'),
  ichraEffectiveOn: january,
};
const ownRecord = (income: string): OwnRecord => ({
  usesTobacco: false,
  dependents: [{ from: january, value: [] }],
  residence: [{ from: january, value: { countyFips: '99001', zipCode: null } }],
  householdIncome: [{ from: january, value: usd(income) }],
});
const silver = snapshot(plan([]));

describe('the employee’s own results', () => {
  it('use the separate test and the separate net cost', () => {
    const test = employeeTest(offer, ownRecord('60000'), 'UNDECIDED', silver);
    expect(test).toEqual(
      testEmployeePtcAffordability(
        ptcInput({ monthStartsOn: '2027-03-01', selfOnlyMonthlyAllowance: usd('300') }),
      ),
    );
    const variantId = silver.variants[0]?.variantId ?? '';
    const named = { variantId, variation: null, decision: 'ACCEPTED' } as const;
    expect(netCostOf(offer, ownRecord('60000'), named, test, silver)).toMatchObject({
      grossMonthly: { state: 'KNOWN', cents: usd('511.20') },
      netMonthly: { state: 'KNOWN', cents: usd('211.20') },
    });
  });

  it('say what is missing', () => {
    const empty = { ...ownRecord('1'), residence: [], householdIncome: [] };
    expect(employeeTest(offer, empty, 'UNDECIDED', silver)).toEqual({
      status: 'INVALID',
      problems: [
        { path: 'residence', message: 'has no value for this month' },
        { path: 'householdIncome', message: 'has no value for this month' },
      ],
    });
    expect(
      employeeTest(offer, { ...ownRecord('1'), residence: [] }, 'UNDECIDED', silver),
    ).toMatchObject({ status: 'INVALID', problems: [{ path: 'residence' }] });
    expect(
      employeeTest(offer, { ...ownRecord('1'), householdIncome: [] }, 'UNDECIDED', silver),
    ).toMatchObject({ status: 'INVALID', problems: [{ path: 'householdIncome' }] });
    expect(employeeTest(offer, ownRecord('60000'), 'UNDECIDED', null)).toMatchObject({
      outcome: { state: 'UNKNOWN', gaps: [{ reason: 'PLAN_DATA_NOT_LOADED' }] },
    });
  });

  it('start coverage at the new year or when the ICHRA starts, whichever is later', () => {
    const start = (change: Partial<MonthlyOffer>) =>
      ownInputs({ ...offer, ...change }, ownRecord('1'), { status: 'INVALID', problems: [] })
        .coverageEffectiveOn;
    expect(start({})).toBe('2027-01-01');
    expect(start({ ichraEffectiveOn: '2027-02-01' })).toBe('2027-02-01');
    const next = { planYearStartsOn: '2027-07-01', monthStartsOn: '2028-02-01' };
    expect(start({ period: next, ichraEffectiveOn: '2027-07-01' })).toBe('2028-01-01');
  });
});

const inputs = (affordableForEmployee: boolean | null): OwnInputs => ({
  members: [adult],
  coverageEffectiveOn: january,
  monthlyAllowance: usd('300'),
  affordableForEmployee,
});
const choices = (extra: Partial<ComparisonChoices> = {}): ComparisonChoices => ({
  scenarioIds: ['no-use', 'low-use'],
  multiplier: '1/1',
  decision: 'ACCEPTED',
  variation: null,
  ...extra,
});
const reduced = {
  ...plan([]),
  variantId: plan([]).variantId.replace(/-01$/, '-05'),
  csrVariation: '87% AV Level Silver Plan',
};
const both = snapshot(plan([]), reduced);
const compared = (own: OwnInputs, choice: ComparisonChoices) => {
  const result = compareForEmployee(both, own, choice);
  if (result.status === 'INVALID') throw new Error(JSON.stringify(result.problems));
  return result;
};

describe('a comparison for an employee', () => {
  it('takes the premium basis and the eligibility from the decision and the test', () => {
    const summary = (affordable: boolean | null, extra: Partial<ComparisonChoices>) => {
      const { premiumBasis, comparison } = compared(inputs(affordable), choices(extra));
      return [
        premiumBasis,
        comparison.eligibility.ichra,
        comparison.scenarios[0]?.ranked[0]?.totalCents,
        comparison.excluded.map(({ reason }) => reason),
      ];
    };
    const yearly = usd('511.20') * 12n;
    const other = ['NOT_DECLARED_ELIGIBLE'];
    expect(summary(false, {})).toEqual([
      'AFTER_ALLOWANCE',
      'ACCEPTED',
      yearly - usd('3600'),
      other,
    ]);
    const optedOut = { decision: 'OPTED_OUT' } as const;
    expect(summary(true, optedOut)).toEqual(['WITHOUT_ALLOWANCE', 'AFFORDABLE', yearly, other]);
    for (const affordable of [false, null])
      expect(summary(affordable, optedOut)).toEqual([
        'WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT',
        'UNAFFORDABLE_AND_OPTED_OUT',
        yearly,
        other,
      ]);
    const declared = { variation: 'SILVER_87' } as const;
    expect(summary(false, declared)[3]).toEqual(['ICHRA_BARS_PREMIUM_TAX_CREDIT']);
    expect(summary(false, { ...optedOut, ...declared })[3]).toEqual(['REPLACED_BY_VARIATION']);
  });

  it('applies the multiplier to every ranking and adds no sensitivity', () => {
    const { comparison } = compared(inputs(null), choices({ multiplier: '3/2' }));
    expect(comparison.scenarios.map(({ stamp }) => stamp.allowedAmountMultiplier)).toEqual([
      '3/2',
      '3/2',
    ]);
    expect(comparison.sensitivity).toEqual([]);
    expect(comparison.scenarios.every(({ assumptions }) => assumptions.length > 0)).toBe(true);
    expect(declaredMultipliers().map(multiplierText)).toEqual(['1/1', '1/2', '3/2']);
  });

  it.each([
    [{ scenarioIds: [] }, 'cannot be empty'],
    [{ scenarioIds: ['no-use', 'no-use'] }, 'must not repeat a scenario'],
    [{ scenarioIds: ['other'] }, 'other is not a published scenario'],
    [{ multiplier: '2/1' }, 'is not a declared multiplier'],
  ])('refuses %o', (extra, message) => {
    const refused = { status: 'INVALID', problems: [{ message }] };
    expect(compareForEmployee(both, inputs(null), choices(extra))).toMatchObject(refused);
    const { scenarioIds, ...rest } = choices(extra);
    if (scenarioIds.length === 1)
      expect(
        evaluateForEmployee(both, inputs(null), reduced.variantId, {
          ...rest,
          scenarioId: scenarioIds[0] ?? '',
        }),
      ).toMatchObject(refused);
  });

  it('agrees with the detail of each plan', () => {
    const [standard] = both.variants;
    const { scenarioIds, ...rest } = choices({ multiplier: '1/2' });
    const { comparison } = compared(inputs(null), choices({ multiplier: '1/2' }));
    for (const [index, scenarioId] of scenarioIds.entries()) {
      const detail = evaluateForEmployee(both, inputs(null), standard?.variantId ?? '', {
        ...rest,
        scenarioId,
      });
      if (detail.status === 'INVALID') throw new Error('invalid');
      const { ranked = [], unranked = [] } = comparison.scenarios[index] ?? {};
      const total = detail.evaluation?.totalHouseholdExpenditure;
      expect(detail.excluded).toBeNull();
      expect(detail.evaluation?.stamp).toEqual(comparison.scenarios[index]?.stamp);
      // This plan files no benefits, so only the year without care has a complete total.
      expect(total?.state).toBe(scenarioId === 'no-use' ? 'KNOWN' : 'PARTIAL');
      expect(total).toMatchObject(
        total?.state === 'KNOWN' ? { cents: ranked[0]?.totalCents } : { gaps: unranked[0]?.gaps },
      );
    }
    expect(
      evaluateForEmployee(both, inputs(null), reduced.variantId, { ...rest, scenarioId: 'no-use' }),
    ).toMatchObject({ excluded: { reason: 'NOT_DECLARED_ELIGIBLE' }, evaluation: null });
    expect(
      evaluateForEmployee(both, inputs(null), 'other', { ...rest, scenarioId: 'no-use' }),
    ).toMatchObject({
      excluded: null,
      evaluation: {
        totalHouseholdExpenditure: { gaps: [{ reason: 'PLAN_NOT_OFFERED_IN_COUNTY' }] },
      },
    });
  });
});

it('measures sensitivity against the multiplier of the rankings', () => {
  const run = (allowedAmountMultiplier?: ReturnType<typeof rational>) => {
    const result = compare({
      snapshot: both,
      household: { members: [adult], coverageEffectiveOn: january },
      eligibility: { ichra: 'NOT_OFFERED', variation: null },
      scenarios: scenarioLibrary.slice(0, 1),
      ...(allowedAmountMultiplier ? { allowedAmountMultiplier } : {}),
    });
    if (result.status === 'INVALID') throw new Error('invalid');
    return result.sensitivity.map(({ stamp }) => stamp.allowedAmountMultiplier);
  };
  expect(run()).toEqual(['1/2', '3/2']);
  expect(run(rational(3n, 2n))).toEqual(['1/2', '1/1']);
});

describe('exact JSON', () => {
  it('copies a snapshot that gives the same hash', async () => {
    const copy = fromExactJson(toExactJson(both)) as typeof both;
    expect(copy).toEqual(both);
    const hash = (from: typeof both) => {
      const result = compareForEmployee(from, inputs(true), choices());
      return resultHash(result);
    };
    expect(await hash(copy)).toBe(await hash(both));
  });

  it('keeps every integer', async () => {
    await fc.assert(
      fc.property(fc.bigInt(), fc.string(), (value, text) => {
        const original = { value, list: [value, text, null, true, 3], text };
        expect(fromExactJson(toExactJson(original))).toEqual(original);
      }),
    );
  });
});
