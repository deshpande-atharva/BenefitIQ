import {
  cents,
  type AllowanceRow,
  type Employee,
  type EmployeeClass,
  type Employment,
  type IchraPolicy,
  type Member,
  type Workforce,
} from '../src/index.ts';

const planYearStartsOn = '2027-01-01';

/** A repeatable sequence, so the same seed always gives the same workforce. */
function sequence(seed: number): (count: number) => number {
  let state = seed;
  return (count) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % count;
  };
}

const counties = {
  dane: { countyFips: '55025', zipCode: '53703' },
  dodge: { countyFips: '55027', zipCode: '53916' },
  greenLake: { countyFips: '55047', zipCode: '54923' },
  rock: { countyFips: '55105', zipCode: '53545' },
} as const;
type County = keyof typeof counties;

const silver: Readonly<Record<County, string>> = {
  dane: '94529WI0240079-01',
  dodge: '38345WI0010163-01',
  greenLake: '38345WI0010163-01',
  rock: '58326WI0090022-01',
};

const madison = 'site-madison';
const janesville = 'site-janesville';

const usual: Employment = {
  fullTime: true,
  salaried: false,
  seasonal: false,
  inWaitingPeriod: false,
  nonResidentAlien: false,
  temporaryPlacement: false,
  bargainingUnit: null,
};

type Role = 'SALARIED' | 'HOURLY_MADISON' | 'HOURLY_JANESVILLE' | 'PART_TIME' | 'UNION';

const roles: readonly { readonly role: Role; readonly count: number }[] = [
  { role: 'SALARIED', count: 11 },
  { role: 'HOURLY_MADISON', count: 11 },
  { role: 'HOURLY_JANESVILLE', count: 10 },
  { role: 'PART_TIME', count: 5 },
  { role: 'UNION', count: 5 },
];

const constant = <T>(value: T) => [{ from: planYearStartsOn, value }];

function dependentsOf(id: string, count: number, next: (count: number) => number): Member[] {
  return Array.from({ length: count }, (_, index): Member => {
    const spouse = index === 0 && next(2) === 0;
    const year = spouse ? 1975 + next(20) : 2010 + next(14);
    return {
      id: `${id}-dependent-${String(index + 1)}`,
      relationship: spouse ? 'SPOUSE' : 'CHILD',
      dateOfBirth: `${String(year)}-0${String(1 + next(9))}-15`,
      usesTobacco: false,
    };
  });
}

function generated(role: Role, number: number, next: (count: number) => number): Employee {
  const id = `employee-${String(number).padStart(3, '0')}`;
  const atJanesville = role === 'HOURLY_JANESVILLE' || (role !== 'HOURLY_MADISON' && next(3) === 0);
  const near: readonly County[] = atJanesville
    ? ['rock', 'rock', 'dane']
    : ['dane', 'dodge', 'greenLake'];
  const county = near[next(near.length)] ?? 'dane';
  const birthYear = 1962 + next(44);
  const hourly = cents(BigInt(1_600 + 25 * next(80)));
  const salary = cents(BigInt(350_000 + 5_000 * next(110)));
  const salaried = role === 'SALARIED';
  const hours = role === 'PART_TIME' ? 1_040n : 2_080n;
  const wages = salaried ? salary * 12n : hourly * hours;
  return {
    id,
    name: `Employee ${String(number).padStart(3, '0')} (Synthetic)`,
    email: `${id}@example.test`,
    dateOfBirth: `${String(birthYear)}-${String(1 + next(12)).padStart(2, '0')}-${String(1 + next(28)).padStart(2, '0')}`,
    usesTobacco: next(8) === 0,
    hiredOn: `${String(2015 + next(11))}-03-01`,
    ichraEffectiveOn: planYearStartsOn,
    dependents: constant(dependentsOf(id, next(4), next)),
    employment: constant({
      ...usual,
      salaried,
      fullTime: role !== 'PART_TIME',
      bargainingUnit: role === 'UNION' ? 'Unit 1 (Synthetic)' : null,
    }),
    residence: constant(counties[county]),
    worksite: constant(atJanesville ? janesville : madison),
    // Household income is at least the wages. Some households have a second earner.
    householdIncome: constant(cents(wages + BigInt(next(3)) * 1_500_000n)),
    pay: salaried
      ? { kind: 'SALARIED', monthly: constant(salary) }
      : { kind: 'HOURLY', rate: constant(hourly) },
    w2: { annualWages: cents(wages), monthsEmployed: 12, wages: 'PROJECTED' },
    decision: constant((['ACCEPTED', 'OPTED_OUT', 'UNDECIDED'] as const)[next(3)] ?? 'UNDECIDED'),
    namedPlan: constant({ variantId: silver[county], variation: null }),
  };
}

/** A home in a county, with a plan sold there. */
const livesIn = (county: County) => ({
  residence: constant(counties[county]),
  namedPlan: constant({ variantId: silver[county], variation: null }),
});

const at40 = { dateOfBirth: '1986-06-15', dependents: constant([]) };

/**
 * Employees placed on purpose, by number. The amounts put each one next to a limit when the public
 * premiums for Dane and Rock counties are used.
 */
const placed: Readonly<Record<number, Partial<Employee>>> = {
  // Dane, 40, class amount $406.77: the poverty line contribution is exactly the highest passing one.
  12: {
    ...at40,
    ...livesIn('dane'),
    // One cent of yearly income above the premium tax credit limit for January.
    householdIncome: constant(cents(2_751_429n)),
  },
  // The same, with one cent of yearly income less.
  13: {
    ...at40,
    ...livesIn('dane'),
    householdIncome: constant(cents(2_751_428n)),
    decision: constant('OPTED_OUT'),
  },
  // Rock, 40, class amount $407.14: one cent above what the poverty line allows.
  23: { ...at40, ...livesIn('rock') },
  // Moves from Dane to Rock in April. The contribution changes, so Form W-2 is not supported.
  14: {
    residence: [
      { from: planYearStartsOn, value: counties.dane },
      { from: '2027-04-15', value: counties.rock },
    ],
    namedPlan: [
      { from: planYearStartsOn, value: { variantId: silver.dane, variation: null } },
      { from: '2027-05-01', value: { variantId: silver.rock, variation: null } },
    ],
  },
  // Moves to the other worksite in March, which counts from May.
  15: {
    worksite: [
      { from: planYearStartsOn, value: madison },
      { from: '2027-03-10', value: janesville },
    ],
  },
  // An hourly rate that falls in June.
  16: {
    pay: {
      kind: 'HOURLY',
      rate: [
        { from: planYearStartsOn, value: cents(2_600n) },
        { from: '2027-06-10', value: cents(1_900n) },
      ],
    },
  },
  // A birthday in July, after the plan year has fixed the age.
  17: { dateOfBirth: '1987-07-01', dependents: constant([]) },
  // Joins in June, so the ICHRA starts in July.
  18: {
    hiredOn: '2027-06-01',
    ichraEffectiveOn: '2027-07-01',
    w2: { annualWages: cents(2_800_000n), monthsEmployed: 7, wages: 'PROJECTED' },
  },
  // Remote, with no site to report to.
  1: {
    worksite: constant(null),
    ...livesIn('greenLake'),
    dateOfBirth: '1964-02-10',
  },
  2: { dateOfBirth: '2003-05-20' },
  // A salary that falls in September.
  3: {
    pay: {
      kind: 'SALARIED',
      monthly: [
        { from: planYearStartsOn, value: cents(480_000n) },
        { from: '2027-09-01', value: cents(400_000n) },
      ],
    },
  },
  // Names a variation that an employee with an accepted ICHRA may not have.
  4: {
    ...livesIn('dane'),
    decision: constant('ACCEPTED'),
    namedPlan: constant({ variantId: '94529WI0240079-05', variation: 'SILVER_87' }),
  },
  // Household income that falls in August, when a second earner stops working.
  5: {
    householdIncome: [
      { from: planYearStartsOn, value: cents(8_400_000n) },
      { from: '2027-08-01', value: cents(4_000_000n) },
    ],
  },
};

export function exampleWorkforce(seed = 20_270_101): Workforce {
  const next = sequence(seed);
  const employees = roles
    .flatMap(({ role, count }) => Array.from({ length: count }, () => role))
    .map((role, index): Employee => ({
      ...generated(role, index + 1, next),
      ...placed[index + 1],
    }));
  return {
    employerName: 'Prairie Lantern Works (Synthetic)',
    planYearStartsOn,
    precedingYearFullTimeEquivalents: 54,
    employeesExpected: 41,
    povertyGuideline: { year: 2026, region: 'CONTIGUOUS' },
    worksites: [
      { id: madison, name: 'Madison site (Synthetic)', ratingArea: 'WI-2', ...counties.dane },
      {
        id: janesville,
        name: 'Janesville site (Synthetic)',
        ratingArea: 'WI-14',
        ...counties.rock,
      },
    ],
    employees,
  };
}

/** One row for each starting age, repeated for one dependent and for two or more. */
const schedule = (
  amounts: readonly (readonly [number, bigint])[],
  increases: readonly [bigint, bigint],
): AllowanceRow[] =>
  amounts.flatMap(([fromAge, amount]) =>
    [0n, ...increases].map((increase, dependents) => ({
      fromAge,
      dependents,
      monthly: cents(amount + increase),
    })),
  );

const base = {
  groupPlanOffered: false,
  ichraOffered: true,
  ichraForHiresFrom: null,
  individualAmounts: [],
} as const;
const notUnion = {
  kind: 'COLLECTIVE_BARGAINING',
  unit: 'Unit 1 (Synthetic)',
  excluded: true,
} as const;
const area = (id: string) => ({ kind: 'RATING_AREA', areas: [id], entireStates: false }) as const;

const salaried: EmployeeClass = {
  ...base,
  id: 'full-time-salaried',
  name: 'Full-time salaried employees',
  criteria: [{ kind: 'FULL_TIME' }, { kind: 'SALARIED' }, notUnion],
  allowances: schedule(
    [
      [0, 26_000n],
      [30, 30_000n],
      [40, 36_000n],
      [50, 50_000n],
      [60, 75_000n],
    ],
    [20_000n, 35_000n],
  ),
};
const hourly = (id: string, name: string, areaId: string, at40: bigint): EmployeeClass => ({
  ...base,
  id,
  name,
  criteria: [{ kind: 'FULL_TIME' }, { kind: 'NON_SALARIED' }, area(areaId), notUnion],
  allowances: schedule(
    [
      [0, 30_000n],
      [40, at40],
      [55, 80_000n],
    ],
    [15_000n, 30_000n],
  ),
});
const partTime: EmployeeClass = {
  ...base,
  id: 'part-time',
  name: 'Part-time employees',
  criteria: [{ kind: 'PART_TIME' }, notUnion],
  allowances: schedule([[0, 20_000n]], [0n, 0n]),
};
const union: EmployeeClass = {
  ...base,
  id: 'bargaining-unit',
  name: 'Employees covered by the collective bargaining agreement',
  criteria: [{ kind: 'COLLECTIVE_BARGAINING', unit: 'Unit 1 (Synthetic)' }],
  groupPlanOffered: true,
  ichraOffered: false,
  allowances: [],
};
const hourlyClasses = [
  hourly('hourly-madison', 'Full-time hourly employees, Madison rating area', 'WI-2', 40_677n),
  hourly(
    'hourly-janesville',
    'Full-time hourly employees, Janesville rating area',
    'WI-14',
    40_714n,
  ),
];

const policy = (id: string, classes: readonly EmployeeClass[]): IchraPolicy => ({
  id,
  definitions: { fullTime: 'SECTION_4980H', partTime: 'SECTION_4980H', seasonal: 'SECTION_4980H' },
  classes,
});

/** The first policy follows every rule. Each of the others breaks one. */
export const examplePolicies: readonly IchraPolicy[] = [
  policy('valid', [salaried, ...hourlyClasses, partTime, union]),
  policy('group-plan-and-ichra', [
    salaried,
    ...hourlyClasses,
    { ...partTime, groupPlanOffered: true },
    union,
  ]),
  policy('age-ratio', [
    {
      ...salaried,
      allowances: salaried.allowances.map((row) =>
        row.fromAge === 60 ? { ...row, monthly: cents(row.monthly + 3_001n) } : row,
      ),
    },
    ...hourlyClasses,
    partTime,
    union,
  ]),
  policy('class-too-small', [
    {
      ...salaried,
      id: 'salaried-madison',
      name: 'Full-time salaried employees, Madison rating area',
      criteria: [...salaried.criteria, area('WI-2')],
    },
    {
      ...salaried,
      id: 'salaried-elsewhere',
      name: 'Full-time salaried employees, all other places',
      criteria: [...salaried.criteria, { ...area('WI-2'), excluded: true }],
    },
    ...hourlyClasses,
    partTime,
    union,
  ]),
  policy('dependent-increase', [
    {
      ...salaried,
      allowances: salaried.allowances.map((row) =>
        row.fromAge === 60 && row.dependents === 2
          ? { ...row, monthly: cents(row.monthly + 5_000n) }
          : row,
      ),
    },
    ...hourlyClasses,
    partTime,
    union,
  ]),
  policy('individual-amount', [
    { ...salaried, individualAmounts: [{ employeeId: 'employee-006', monthly: cents(90_000n) }] },
    ...hourlyClasses,
    partTime,
    union,
  ]),
];

/** The committed file. Amounts are integer cents written as text. */
export const exampleFile = (): string =>
  `${JSON.stringify(
    { workforce: exampleWorkforce(), policies: examplePolicies },
    (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
    2,
  )}\n`;
