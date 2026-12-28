import { cents, type Employee, type IchraPolicy, type Workforce } from '@benefitiq/rules';
import { z } from 'zod';

/** Integer cents as text, as in every serialized amount. */
const amount = z
  .string()
  .regex(/^\d{1,12}$/)
  .transform((text) => cents(BigInt(text)));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dated = <T extends z.ZodType>(value: T) =>
  z.array(z.strictObject({ from: date, value })).min(1);
const location = { countyFips: z.string().regex(/^\d{5}$/), zipCode: z.string().nullable() };

const employee = z.strictObject({
  id: z.string().min(1),
  /** The file may hold invented people only. */
  name: z.string().endsWith('(Synthetic)'),
  email: z.string().endsWith('@example.test'),
  dateOfBirth: date,
  usesTobacco: z.boolean(),
  hiredOn: date,
  ichraEffectiveOn: date,
  dependents: dated(
    z.array(
      z.strictObject({
        id: z.string(),
        relationship: z.enum(['SPOUSE', 'CHILD']),
        dateOfBirth: date,
        usesTobacco: z.boolean(),
      }),
    ),
  ),
  employment: dated(
    z.strictObject({
      fullTime: z.boolean(),
      salaried: z.boolean(),
      seasonal: z.boolean(),
      inWaitingPeriod: z.boolean(),
      nonResidentAlien: z.boolean(),
      temporaryPlacement: z.boolean(),
      bargainingUnit: z.string().nullable(),
    }),
  ),
  residence: dated(z.strictObject(location)),
  worksite: dated(z.string().nullable()),
  householdIncome: dated(amount),
  pay: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('HOURLY'), rate: dated(amount) }),
    z.strictObject({ kind: z.literal('SALARIED'), monthly: dated(amount) }),
  ]),
  w2: z.strictObject({
    annualWages: amount,
    monthsEmployed: z.int(),
    wages: z.enum(['FINAL', 'PROJECTED']),
  }),
  decision: dated(z.enum(['ACCEPTED', 'OPTED_OUT', 'UNDECIDED'])),
  namedPlan: dated(
    z
      .strictObject({
        variantId: z.string(),
        variation: z
          .enum([
            'SILVER_73',
            'SILVER_87',
            'SILVER_94',
            'ZERO_COST_SHARING',
            'LIMITED_COST_SHARING',
          ])
          .nullable(),
      })
      .nullable(),
  ),
});

const excluded = z.boolean().default(false);
const criterion = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum([
      'FULL_TIME',
      'PART_TIME',
      'SALARIED',
      'NON_SALARIED',
      'SEASONAL',
      'WAITING_PERIOD',
      'NON_RESIDENT_ALIEN',
      'TEMPORARY_PLACEMENT',
    ]),
    excluded,
  }),
  z.strictObject({ kind: z.literal('COLLECTIVE_BARGAINING'), unit: z.string(), excluded }),
  z.strictObject({
    kind: z.literal('RATING_AREA'),
    areas: z.array(z.string()),
    entireStates: z.boolean(),
    excluded,
  }),
  z.strictObject({
    kind: z.literal('OTHER'),
    description: z.string(),
    employeeIds: z.array(z.string()),
  }),
]);
const definition = z.enum(['SECTION_105H', 'SECTION_4980H']);

const policy = z.strictObject({
  id: z.string(),
  definitions: z.strictObject({ fullTime: definition, partTime: definition, seasonal: definition }),
  classes: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      criteria: z.array(criterion),
      groupPlanOffered: z.boolean(),
      ichraOffered: z.boolean(),
      ichraForHiresFrom: date.nullable(),
      allowances: z.array(
        z.strictObject({ fromAge: z.int(), dependents: z.int(), monthly: amount }),
      ),
      individualAmounts: z.array(z.strictObject({ employeeId: z.string(), monthly: amount })),
    }),
  ),
});

const file = z.strictObject({
  workforce: z.strictObject({
    employerName: z.string().endsWith('(Synthetic)'),
    planYearStartsOn: date,
    precedingYearFullTimeEquivalents: z.int().nonnegative(),
    employeesExpected: z.int(),
    povertyGuideline: z.strictObject({
      year: z.int(),
      region: z.enum(['CONTIGUOUS', 'ALASKA', 'HAWAII']),
    }),
    worksites: z.array(
      z.strictObject({ id: z.string(), name: z.string(), ratingArea: z.string(), ...location }),
    ),
    employees: z.array(employee satisfies z.ZodType<Employee>),
  }) satisfies z.ZodType<Workforce>,
  policies: z.array(policy satisfies z.ZodType<IchraPolicy>).min(1),
});

export type AffordabilityFile = z.output<typeof file>;

export const parseAffordabilityFile = (text: string): AffordabilityFile =>
  file.parse(JSON.parse(text));
