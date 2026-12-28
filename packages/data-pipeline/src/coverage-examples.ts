import {
  cents,
  evaluate,
  findScenario,
  round,
  type Amount,
  type Cents,
  type Household,
  type PlanSnapshot,
  type ReasonCode,
  type Scenario,
  type ServiceCategory,
} from '@benefitiq/rules';
import type { Row } from './csv.ts';

/** Another way an issuer could have treated some services. CMS does not settle these choices. */
interface Treatment {
  readonly id: string;
  readonly statement: string;
  readonly from: ServiceCategory;
  readonly to: ServiceCategory;
}

interface Example {
  readonly scenarioId: string;
  readonly prefix: string;
  readonly treatments: readonly Treatment[];
}

export const examples: readonly Example[] = [
  {
    scenarioId: 'cms-having-a-baby',
    prefix: 'SBCHavingaBaby',
    treatments: [
      {
        id: 'PRENATAL_TESTS_PREVENTIVE',
        statement: 'Prenatal laboratory tests are priced as preventive care',
        from: 'LABORATORY',
        to: 'PREVENTIVE_CARE',
      },
      {
        id: 'ULTRASOUNDS_PREVENTIVE',
        statement: 'Prenatal ultrasounds are priced as preventive care',
        from: 'XRAY',
        to: 'PREVENTIVE_CARE',
      },
      {
        id: 'OBSTETRIC_FEE_INPATIENT',
        statement: 'The obstetric fee is priced as an inpatient physician service',
        from: 'MATERNITY_PROFESSIONAL',
        to: 'INPATIENT_PHYSICIAN',
      },
    ],
  },
  {
    scenarioId: 'cms-managing-diabetes',
    prefix: 'SBCHavingDiabetes',
    treatments: [
      {
        id: 'SUPPLIES_AS_DRUGS',
        statement: 'Diabetes supplies are priced as generic drugs',
        from: 'DIABETES_SUPPLIES',
        to: 'GENERIC_DRUG',
      },
      {
        id: 'EDUCATION_AS_VISIT',
        statement: 'Diabetes education is priced as a primary care visit',
        from: 'DIABETES_EDUCATION',
        to: 'PRIMARY_CARE_VISIT',
      },
      {
        id: 'GENERICS_PREVENTIVE',
        statement: 'Generic maintenance drugs are priced as preventive care',
        from: 'GENERIC_DRUG',
        to: 'PREVENTIVE_CARE',
      },
      {
        id: 'INSULIN_AS_BRAND',
        statement: 'Insulin is priced as a preferred brand drug',
        from: 'INSULIN',
        to: 'PREFERRED_BRAND_DRUG',
      },
      {
        id: 'TESTS_PREVENTIVE',
        statement: 'Laboratory tests are priced as preventive care',
        from: 'LABORATORY',
        to: 'PREVENTIVE_CARE',
      },
    ],
  },
  {
    scenarioId: 'cms-simple-fracture',
    prefix: 'SBCHavingSimplefracture',
    treatments: [
      {
        id: 'THERAPY_AS_FACILITY',
        statement: 'Physical therapy is priced as outpatient facility care',
        from: 'PHYSICAL_THERAPY',
        to: 'OUTPATIENT_FACILITY',
      },
    ],
  },
];

export type Classification =
  'MATCH_WITHIN_TOLERANCE' | 'MISMATCH_EXPLAINED' | 'MISMATCH_UNEXPLAINED' | 'NOT_COMPARED';

export type Components = readonly [deductible: Cents, copay: Cents, coinsurance: Cents];

export interface ExampleResult {
  readonly scenarioId: string;
  readonly issuerId: string;
  readonly variantId: string;
  readonly classification: Classification;
  /** Why the result was explained or could not be compared. */
  readonly reasons: readonly string[];
  readonly filed: Components;
  /** Rounded as CMS instructs. Null when the engine has no known amount. */
  readonly calculated: Components | null;
}

/** SBC instructions: $100 or more to the nearest hundred, and less to the nearest ten. */
export const roundForExample = (amount: Cents): Cents =>
  cents(
    round({ numerator: amount, denominator: 1n }, 'HALF_UP', amount >= 10_000n ? 10_000n : 1_000n),
  );

/** Within one rounding step, because issuers round before or after applying a plan's limits. */
export const withinTolerance = (filed: Components, calculated: Components): boolean =>
  filed.every((amount, index) => {
    const other = calculated[index] ?? amount;
    const difference = amount > other ? amount - other : other - amount;
    return difference <= (amount >= 10_000n || other >= 10_000n ? 10_000n : 1_000n);
  });

const person: Household = {
  members: [{ id: 'person', relationship: 'SELF', dateOfBirth: '1986-06-15', usesTobacco: false }],
  coverageEffectiveOn: '2027-01-01',
};

const treat = (scenario: Scenario, treatments: readonly Treatment[]): Scenario => ({
  ...scenario,
  events: scenario.events.map((event) => {
    const treatment = treatments.find((item) => item.from === event.service);
    return treatment ? { ...event, service: treatment.to } : event;
  }),
});

const subsets = <T>(items: readonly T[]): T[][] =>
  items.reduce<T[][]>((sets, item) => [...sets, ...sets.map((set) => [...set, item])], [[]]);

function filedAmount(row: Row, column: string): Cents {
  const match = /^\$(\d{1,3}(?:,\d{3})*|\d+)$/.exec(row.get(column));
  if (!match) throw new Error(`${row.get('PlanId')} ${column}: "${row.get(column)}"`);
  return (BigInt((match[1] ?? '').replaceAll(',', '')) * 100n) as Cents;
}

export interface FiledVariant {
  readonly row: Row;
  readonly snapshot: PlanSnapshot;
}

function calculate({ row, snapshot }: FiledVariant, scenario: Scenario) {
  const result = evaluate({
    snapshot,
    countyFips: snapshot.countyFips,
    variantId: row.get('PlanId'),
    household: person,
    scenario,
  });
  if (result.status !== 'EVALUATED' || !result.care)
    throw new Error(`${row.get('PlanId')} was not evaluated`);
  const { deductible, copay, coinsurance, allowedAmount } = result.care;
  const amounts: Amount[] = [deductible, copay, coinsurance];
  const reasons = new Set<ReasonCode>(
    amounts.flatMap((amount) =>
      amount.state === 'KNOWN' ? [] : amount.gaps.map((gap) => gap.reason),
    ),
  );
  const [first, second, third] = amounts.map((amount) =>
    amount.state === 'KNOWN' ? roundForExample(amount.cents) : null,
  );
  return {
    components:
      first != null && second != null && third != null ? ([first, second, third] as const) : null,
    reasons: [...reasons].sort(),
    /** The member pays for every covered service in full before the deductible is met. */
    paysEverything:
      copay.state === 'KNOWN' &&
      copay.cents === 0n &&
      coinsurance.state === 'KNOWN' &&
      coinsurance.cents === 0n &&
      deductible.state === 'KNOWN' &&
      deductible.cents > 0n &&
      snapshot.variants
        .find((item) => item.variantId === row.get('PlanId'))
        ?.limits.some(
          (limit) =>
            limit.limitType === 'DEDUCTIBLE' &&
            limit.coverage === 'INDIVIDUAL' &&
            limit.scope !== 'DRUG' &&
            limit.cents !== null &&
            limit.cents > deductible.cents,
        ) === true,
    allowedAmount,
  };
}

/**
 * Compares calculated coverage examples with the ones issuers filed. A mismatch is explained only
 * by a listed cause, and one treatment has to serve all of an issuer's plans for an example.
 */
export function compareExamples(variants: readonly FiledVariant[]): ExampleResult[] {
  const issuers = [...new Set(variants.map(({ row }) => row.get('IssuerId')))].sort();
  return examples.flatMap(({ scenarioId, prefix, treatments }) => {
    const scenario = findScenario(scenarioId);
    if (!scenario) throw new Error(`No scenario ${scenarioId}`);
    const filedFor = (row: Row): Components => [
      filedAmount(row, `${prefix}Deductible`),
      filedAmount(row, `${prefix}Copayment`),
      filedAmount(row, `${prefix}Coinsurance`),
    ];
    return issuers.flatMap((issuerId) => {
      const entries = variants
        .filter(({ row }) => row.get('IssuerId') === issuerId)
        .map((variant) => ({
          variant,
          filed: filedFor(variant.row),
          base: calculate(variant, scenario),
        }));
      const total = (filed: Components) => filed.reduce((sum, amount) => sum + amount, 0n);
      // Where the member pays for everything, the filed total shows the allowed amounts used.
      const otherAmounts = entries.some(
        ({ filed, base }) =>
          base.paysEverything &&
          base.components !== null &&
          total(filed) > 0n &&
          !withinTolerance([total(filed) as Cents, 0n as Cents, 0n as Cents], base.components),
      );
      const open = entries.filter(
        ({ filed, base }) => base.components && !withinTolerance(filed, base.components),
      );
      let best: { treatments: readonly Treatment[]; matched: ReadonlySet<string> } = {
        treatments: [],
        matched: new Set(),
      };
      for (const candidate of subsets(treatments).sort((a, b) => a.length - b.length)) {
        const treated = treat(scenario, candidate);
        const matched = new Set(
          open
            .filter(({ variant, filed }) => {
              const { components } = calculate(variant, treated);
              return components !== null && withinTolerance(filed, components);
            })
            .map(({ variant }) => variant.row.get('PlanId')),
        );
        if (matched.size > best.matched.size) best = { treatments: candidate, matched };
      }
      return entries.map(({ variant, filed, base }): ExampleResult => {
        const variantId = variant.row.get('PlanId');
        const result = (classification: Classification, reasons: readonly string[] = []) => ({
          scenarioId,
          issuerId,
          variantId,
          classification,
          reasons,
          filed,
          calculated: base.components,
        });
        if (!base.components) return result('NOT_COMPARED', base.reasons);
        if (withinTolerance(filed, base.components)) return result('MATCH_WITHIN_TOLERANCE');
        if (variantId.endsWith('-03') && total(filed) === 0n)
          return result('MISMATCH_EXPLAINED', ['LIMITED_COST_SHARING_FILED_AS_ZERO']);
        if (best.matched.has(variantId))
          return result(
            'MISMATCH_EXPLAINED',
            best.treatments.map((item) => item.id),
          );
        if (otherAmounts) return result('MISMATCH_EXPLAINED', ['OTHER_ALLOWED_AMOUNTS']);
        return result('MISMATCH_UNEXPLAINED');
      });
    });
  });
}
