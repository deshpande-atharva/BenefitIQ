import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { examplePolicies, exampleWorkforce } from '../fixtures/affordability.ts';
import { resultHash } from '../hash/sha256.ts';
import {
  assessWorkforce,
  belongsTo,
  cents,
  illustrateNetCost,
  offeredAllowance,
  officialLcsp,
  testEmployeePtcAffordability,
  testEmployerSafeHarbor,
  validatePolicy,
  type AssessmentInput,
  type EmployerSafeHarborInput,
  type IchraPolicy,
  type IncomeProxy,
  type OfficialLcspTable,
} from '../src/index.ts';
import {
  amounts,
  classMember,
  dates,
  employeeClass,
  harborInput,
  lcspRow,
  policyOf,
  povertyLine,
  ptcInput,
  salary,
  table,
  tables,
} from './support/affordability.ts';
import { adult, plan, rate, snapshot, usd } from './support/fixtures.ts';

const money = (max: number) => fc.integer({ min: 0, max }).map((value) => cents(BigInt(value)));
const month = fc
  .integer({ min: 1, max: 12 })
  .map((value) => `2027-${String(value).padStart(2, '0')}-01`);

const employee = (allowance: ReturnType<typeof cents>, income: ReturnType<typeof cents>) => {
  const result = testEmployeePtcAffordability(
    ptcInput({ selfOnlyMonthlyAllowance: allowance, annualHouseholdIncome: income }),
  );
  if (result.status === 'INVALID' || result.outcome.state === 'UNKNOWN')
    throw new Error('Expected a result');
  return result.outcome;
};
const employer = (extra: Partial<EmployerSafeHarborInput>) => {
  const result = testEmployerSafeHarbor(harborInput(extra));
  if (result.status === 'INVALID' || result.outcome.state !== 'KNOWN')
    throw new Error('Expected a result');
  return result.outcome;
};

/** Every wage proxy, built from one amount so that a higher amount is a higher wage. */
const proxies: readonly ((amount: bigint) => IncomeProxy)[] = [
  (amount) => ({
    kind: 'FORM_W2_WAGES',
    annualWages: cents(amount * 12n),
    monthsEmployed: 12,
    wages: 'FINAL',
    contributionConsistent: true,
  }),
  (amount) => ({
    kind: 'RATE_OF_PAY_HOURLY',
    rateOnFirstDayOfPlanYear: cents(amount / 100n),
    lowestRateInMonth: cents(amount / 100n),
  }),
  (amount) => ({ ...salary('0'), monthlySalaryOnFirstDayOfPlanYear: cents(amount) }),
];

it('never turns affordable into unaffordable when the allowance rises', async () => {
  await fc.assert(
    fc.property(money(80_000), money(80_000), money(9_000_000), (allowance, more, income) => {
      const higher = cents(allowance + more);
      if (employee(allowance, income).affordableForEmployee)
        expect(employee(higher, income).affordableForEmployee).toBe(true);
      const proxy = { ...salary('0'), monthlySalaryOnFirstDayOfPlanYear: cents(income / 12n) };
      for (const item of [proxy, povertyLine])
        if (employer({ proxy: item, selfOnlyMonthlyAllowance: allowance }).safeHarborMet)
          expect(employer({ proxy: item, selfOnlyMonthlyAllowance: higher }).safeHarborMet).toBe(
            true,
          );
    }),
  );
});

it('never turns affordable into unaffordable when income or wages rise', async () => {
  await fc.assert(
    fc.property(money(60_000), money(700_000), money(700_000), (allowance, income, more) => {
      if (employee(allowance, cents(income * 12n)).affordableForEmployee)
        expect(employee(allowance, cents((income + more) * 12n)).affordableForEmployee).toBe(true);
      for (const proxy of proxies) {
        const met = (amount: bigint) =>
          employer({ proxy: proxy(amount), selfOnlyMonthlyAllowance: allowance }).safeHarborMet;
        if (met(income)) expect(met(income + more)).toBe(true);
      }
    }),
  );
});

it('passes exactly up to the highest contribution that it reports', async () => {
  await fc.assert(
    fc.property(money(60_000), money(9_000_000), (allowance, income) => {
      const outcome = employee(allowance, income);
      expect(outcome.affordableForEmployee).toBe(
        outcome.requiredContributionMonthly <= outcome.highestPassingContributionMonthly,
      );
      // The limit is income x 511 / 60,000 cents a month.
      expect(outcome.affordableForEmployee).toBe(
        outcome.requiredContributionMonthly * 60_000n <= income * 511n,
      );
    }),
  );
});

/** Null marks something the test could not find. The outcome must then say why. */
const nullable = new Set(['lcsp', 'percentage', 'ratingArea', 'zipCode', 'parameterId', 'wages']);
function missingParts(value: unknown, path = 'stamp'): string[] {
  if (value === null) return nullable.has(path.split('.').at(-1) ?? '') ? [] : [path];
  if (value === undefined || value === '') return [path];
  return typeof value === 'object'
    ? Object.entries(value).flatMap(([key, item]) => missingParts(item, `${path}.${key}`))
    : [];
}

it('stamps every result completely', async () => {
  const anyTables = fc.constantFrom<readonly OfficialLcspTable[]>(tables, []);
  await fc.assert(
    fc.property(
      month,
      anyTables,
      fc.constantFrom('RESIDENCE', 'PRIMARY_WORKSITE'),
      fc.constantFrom('LOOK_BACK_MONTH', 'CURRENT_MONTH'),
      fc.constantFrom<IncomeProxy>(povertyLine, ...proxies.map((proxy) => proxy(400_000n))),
      (monthStartsOn, loaded, locationBasis, lookBack, proxy) => {
        const harbor = testEmployerSafeHarbor(
          harborInput({ monthStartsOn, tables: loaded, locationBasis, lookBack, proxy }),
        );
        const own = testEmployeePtcAffordability(ptcInput({ monthStartsOn }));
        const cost = illustrateNetCost({
          ...dates,
          monthStartsOn,
          employeeId: 'ana',
          variantId: '90001ZZ0010001-01',
          members: [adult],
          coverageEffectiveOn: '2027-01-01',
          monthlyAllowance: usd('300.00'),
          decision: 'ACCEPTED',
          affordableForEmployee: null,
          variation: null,
          snapshot: snapshot(plan([])),
        });
        if (harbor.status === 'INVALID' || own.status === 'INVALID' || cost.status === 'INVALID')
          throw new Error('Expected results');
        for (const { stamp } of [harbor, own, cost]) expect(missingParts(stamp)).toEqual([]);
        expect(Object.keys(own.stamp).sort()).toEqual(
          [
            ...['age', 'effectiveFrom', 'effectiveTo', 'engineVersion', 'incomeMeasure', 'lcsp'],
            ...['location', 'parameterVersion', 'percentage', 'planYearStartsOn', 'safeHarbor'],
            'source',
          ].sort(),
        );
        expect(Object.keys(harbor.stamp).sort()).toEqual(
          [
            ...['age', 'effectiveFrom', 'effectiveTo', 'engineVersion', 'lcsp', 'location'],
            ...['lookBack', 'parameterVersion', 'percentage', 'planYearStartsOn', 'safeHarbor'],
            'source',
          ].sort(),
        );
        expect(harbor.stamp.lcsp === null).toBe(harbor.outcome.state === 'UNKNOWN');
        expect(harbor.stamp.lcsp?.kind ?? 'OFFICIAL_EMPLOYER_TABLE').toBe(
          'OFFICIAL_EMPLOYER_TABLE',
        );
        expect(own.stamp.lcsp?.kind).toBe('DERIVED_FROM_PLAN_DATA');
        expect(harbor.stamp.effectiveFrom).toBe(monthStartsOn);
      },
    ),
  );
});

it('ignores table versions published after the plan year starts', async () => {
  const late = fc.record({
    planYear: fc.constantFrom(2025, 2026, 2027),
    day: fc.integer({ min: 2, max: 28 }),
    amount: fc.integer({ min: 1, max: 2_000 }),
  });
  await fc.assert(
    fc.property(month, fc.array(late, { maxLength: 4 }), (monthStartsOn, others) => {
      const added = others.map(({ planYear, day, amount }, index) =>
        table(
          planYear,
          `2027-01-${String(day).padStart(2, '0')}`,
          [lcspRow('99001', `${String(amount)}.00`)],
          `late-${String(index)}`,
        ),
      );
      const run = (items: readonly OfficialLcspTable[]) =>
        testEmployerSafeHarbor(harborInput({ monthStartsOn, tables: items }));
      expect(run([...tables, ...added])).toEqual(run(tables));
    }),
  );
});

/** Rechecks the rule from the amounts employees would receive, not from the schedule. */
function sameTerms(policy: IchraPolicy, members: readonly ReturnType<typeof classMember>[]) {
  for (const item of policy.classes) {
    const offers = members
      .filter((member) => belongsTo(item, member))
      .map((member) => ({
        member,
        self: item.individualAmounts.some((entry) => entry.employeeId === member.id)
          ? null
          : offeredAllowance(item, member, 0),
        amount: offeredAllowance(item, member, member.dependents),
      }));
    for (const a of offers)
      for (const b of offers) {
        if (a.self === null || b.self === null || a.amount === null || b.amount === null) continue;
        if (a.member.age <= b.member.age && a.self > b.self) return false;
        if (a.member.age <= b.member.age && b.self > 3n * a.self) return false;
        const increase = [a.amount - a.self, b.amount - b.self] as const;
        if (a.member.dependents === b.member.dependents && increase[0] !== increase[1])
          return false;
        if (a.member.dependents <= b.member.dependents && increase[0] > increase[1]) return false;
      }
  }
  return true;
}

it('never passes a policy whose terms vary beyond age and dependents', async () => {
  const dollars = fc.integer({ min: 1, max: 9 }).map((value) => value * 100);
  let passed = 0;
  let blocked = 0;
  await fc.assert(
    fc.property(
      fc.tuple(dollars, dollars, dollars),
      fc.tuple(dollars, dollars, dollars),
      fc.boolean(),
      fc.array(fc.tuple(fc.integer({ min: 18, max: 70 }), fc.integer({ min: 0, max: 3 })), {
        minLength: 1,
        maxLength: 8,
      }),
      fc.option(dollars, { nil: null }),
      ([low, middle, high], [one, two, three], sorted, people, promised) => {
        const base = sorted ? [low, middle, high].sort((a, b) => a - b) : [low, middle, high];
        const extra = sorted ? [one, one, one] : [one, two, three];
        const rows = [18, 35, 55].flatMap((age, index) => [
          [age, 0, base[index] ?? 0] as const,
          [age, 1, (base[index] ?? 0) + (extra[index] ?? 0)] as const,
        ]);
        const members = people.map(([age, dependents], index) =>
          classMember(`e${String(index)}`, { age, dependents }),
        );
        const policy = policyOf([
          employeeClass('all', [{ kind: 'FULL_TIME' }], {
            allowances: amounts(...rows),
            individualAmounts:
              promised === null
                ? []
                : [{ employeeId: 'e0', monthly: cents(BigInt(promised) * 100n) }],
          }),
        ]);
        const result = validatePolicy(policy, members, 60);
        if (result.status === 'INVALID') throw new Error('Expected a validation');
        const [item] = policy.classes;
        const [member] = members;
        const outside =
          promised !== null &&
          item &&
          member &&
          offeredAllowance({ ...item, individualAmounts: [] }, member, member.dependents) !==
            BigInt(promised) * 100n;
        if (outside === true || !sameTerms(policy, members)) {
          blocked += 1;
          expect(result.publishable).toBe(false);
        } else if (result.publishable) passed += 1;
      },
    ),
    { numRuns: 500 },
  );
  // Both outcomes must occur, or the property would prove nothing.
  expect(passed).toBeGreaterThan(20);
  expect(blocked).toBeGreaterThan(100);
});

it('gives the same bytes for the same input, whatever the order of its lists', async () => {
  const flat = [
    '0-14',
    ...Array.from({ length: 49 }, (_, index) => String(index + 15)),
    '64 and over',
  ];
  const counties = ['55025', '55027', '55047', '55105'];
  const [policy] = examplePolicies;
  if (!policy) throw new Error('No policy');
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 1_000 }), month, async (seed, monthStartsOn) => {
      const input = (reversed: boolean): AssessmentInput => {
        const order = <T>(items: T[]) => (reversed ? items.toReversed() : items);
        return {
          workforce: exampleWorkforce(seed),
          policies: [{ from: '2027-01-01', value: policy }],
          monthStartsOn,
          lookBack: 'LOOK_BACK_MONTH',
          locationBases: ['RESIDENCE'],
          tables: [table(2026, '2025-12-10', order(counties.map((id) => lcspRow(id, '600.00'))))],
          snapshots: order(
            counties.map((countyFips) => ({
              ...snapshot(plan([], { rates: flat.map((band) => rate(band, '700.00')) })),
              countyFips,
            })),
          ),
        };
      };
      const hash = await resultHash(assessWorkforce(input(false)));
      expect(await resultHash(assessWorkforce(input(false)))).toBe(hash);
      expect(await resultHash(assessWorkforce(input(true)))).toBe(hash);
    }),
    { numRuns: 25 },
  );
  // This assesses a whole workforce 75 times, which is slow when other checks share the processor.
}, 30_000);

it('has no plan comparison in anything an employer sees', () => {
  const banned = /rank|best|score|recommend|cheap|compare/i;
  const keys = (value: unknown): string[] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, item]) => [key, ...keys(item)])
      : [];
  const harbor = testEmployerSafeHarbor(harborInput());
  expect(keys(harbor).filter((key) => banned.test(key))).toEqual([]);
  // The only plan named is the one CMS names for the location.
  expect(
    JSON.stringify(harbor, (_key, value: unknown) =>
      typeof value === 'bigint' ? '' : value,
    ).match(/planId/g),
  ).toHaveLength(1);
  expect(
    officialLcsp(tables, 2026, '2027-01-01', { countyFips: '99001', zipCode: null }, 40),
  ).toHaveProperty('source.planId');
});
