import {
  add,
  cents,
  evaluate,
  findScenario,
  round,
  serviceMappings,
  type Amount,
  type BenefitScope,
  type Cents,
  type Household,
  type LimitType,
  type PlanSnapshot,
  type PlanVariant,
  type ReasonCode,
  type Scenario,
  type ServiceCategory,
} from '@benefitiq/rules';
import type { Row } from './csv.ts';

/** Raise this when a convention changes. The report records it. */
export const conventionVersion = '2.0.0';

/**
 * An alternative service mapping an issuer could have used. CMS does not settle these choices.
 * Only this comparison applies conventions. Evaluations always use the engine's own mapping.
 */
interface Convention {
  readonly id: string;
  readonly statement: string;
  readonly change:
    | { readonly from: ServiceCategory; readonly to: ServiceCategory }
    /** Prices the services of this category in one visit as a single service. */
    | { readonly combineVisit: ServiceCategory };
}

interface Example {
  readonly scenarioId: string;
  readonly prefix: string;
  readonly conventions: readonly Convention[];
}

export const examples: readonly Example[] = [
  {
    scenarioId: 'cms-having-a-baby',
    prefix: 'SBCHavingaBaby',
    conventions: [
      {
        id: 'PRENATAL_TESTS_PREVENTIVE',
        statement: 'Prenatal laboratory tests are priced as preventive care',
        change: { from: 'LABORATORY', to: 'PREVENTIVE_CARE' },
      },
      {
        id: 'ULTRASOUNDS_PREVENTIVE',
        statement: 'Prenatal ultrasounds are priced as preventive care',
        change: { from: 'XRAY', to: 'PREVENTIVE_CARE' },
      },
      {
        id: 'OBSTETRIC_FEE_INPATIENT',
        statement: 'The obstetric fee is priced as an inpatient physician service',
        change: { from: 'MATERNITY_PROFESSIONAL', to: 'INPATIENT_PHYSICIAN' },
      },
    ],
  },
  {
    scenarioId: 'cms-managing-diabetes',
    prefix: 'SBCHavingDiabetes',
    conventions: [
      {
        id: 'SUPPLIES_AS_DRUGS',
        statement: 'Diabetes supplies are priced as generic drugs',
        change: { from: 'DIABETES_SUPPLIES', to: 'GENERIC_DRUG' },
      },
      {
        id: 'EDUCATION_AS_VISIT',
        statement: 'Diabetes education is priced as a primary care visit',
        change: { from: 'DIABETES_EDUCATION', to: 'PRIMARY_CARE_VISIT' },
      },
      {
        id: 'GENERICS_PREVENTIVE',
        statement: 'Generic maintenance drugs are priced as preventive care',
        change: { from: 'GENERIC_DRUG', to: 'PREVENTIVE_CARE' },
      },
      {
        id: 'INSULIN_AS_BRAND',
        statement: 'Insulin is priced as a preferred brand drug',
        change: { from: 'INSULIN', to: 'PREFERRED_BRAND_DRUG' },
      },
      {
        id: 'TESTS_PREVENTIVE',
        statement: 'Laboratory tests are priced as preventive care',
        change: { from: 'LABORATORY', to: 'PREVENTIVE_CARE' },
      },
    ],
  },
  {
    scenarioId: 'cms-simple-fracture',
    prefix: 'SBCHavingSimplefracture',
    conventions: [
      {
        id: 'THERAPY_AS_FACILITY',
        statement: 'Physical therapy is priced as outpatient facility care',
        change: { from: 'PHYSICAL_THERAPY', to: 'OUTPATIENT_FACILITY' },
      },
      {
        id: 'ONE_SPECIALIST_COPAY_PER_VISIT',
        statement: 'The specialist services of the follow-up visit are priced as one service',
        change: { combineVisit: 'SPECIALIST_VISIT' },
      },
    ],
  },
];

export type Classification =
  'MATCH_WITHIN_TOLERANCE' | 'MISMATCH_EXPLAINED' | 'MISMATCH_UNEXPLAINED' | 'NOT_COMPARED';

export type Components = readonly [deductible: Cents, copay: Cents, coinsurance: Cents];

/** Ways a filed example conflicts with the terms the issuer filed for the same plan. */
export const contradictions = {
  DEDUCTIBLE_ABOVE_PLAN_DEDUCTIBLE: 'The example files a larger deductible than the plan has.',
  COPAY_WITHOUT_COPAY_TERMS: 'The example files a copay, and no benefit of the plan has one.',
  COINSURANCE_WITHOUT_COINSURANCE_TERMS:
    'The example files coinsurance, and no benefit of the plan has any.',
  TOTAL_ABOVE_PLAN_MOOP: 'The example files more cost sharing than the plan maximum allows.',
  EMERGENCY_CARE_LEFT_OUT_OF_DEDUCTIBLE:
    'The filed deductible is reproduced only when emergency care skips it, and the plan files emergency care as due after the deductible.',
} as const;

export type ContradictionId = keyof typeof contradictions;

export interface ExampleResult {
  readonly scenarioId: string;
  readonly issuerId: string;
  readonly variantId: string;
  readonly classification: Classification;
  /** Why the result was explained or could not be compared. */
  readonly reasons: readonly string[];
  /** Conventions that reproduce the filed amounts when each is applied alone. */
  readonly reproducedAloneBy: readonly string[];
  readonly contradictions: readonly ContradictionId[];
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
function amountsAgree(a: Cents, b: Cents): boolean {
  const difference = a > b ? a - b : b - a;
  return difference <= (a >= 10_000n || b >= 10_000n ? 10_000n : 1_000n);
}

export const withinTolerance = (filed: Components, calculated: Components): boolean =>
  amountsAgree(filed[0], calculated[0]) &&
  amountsAgree(filed[1], calculated[1]) &&
  amountsAgree(filed[2], calculated[2]);

const person: Household = {
  members: [{ id: 'person', relationship: 'SELF', dateOfBirth: '1986-06-15', usesTobacco: false }],
  coverageEffectiveOn: '2027-01-01',
};

function applyConventions(scenario: Scenario, conventions: readonly Convention[]): Scenario {
  const services = new Map(
    conventions.flatMap(({ change }) =>
      'from' in change ? [[change.from, change.to] as const] : [],
    ),
  );
  const combine = new Set(
    conventions.flatMap(({ change }) => ('combineVisit' in change ? [change.combineVisit] : [])),
  );
  const events = scenario.events.map((event) => ({
    ...event,
    service: services.get(event.service) ?? event.service,
  }));
  const combined = new Map<string, (typeof events)[number]>();
  for (const event of events) {
    const key =
      event.encounterId !== undefined && combine.has(event.service)
        ? `${event.encounterId} ${event.service}`
        : event.id;
    const first = combined.get(key);
    combined.set(
      key,
      first ? { ...first, allowedAmount: add(first.allowedAmount, event.allowedAmount) } : event,
    );
  }
  return { ...scenario, events: [...combined.values()] };
}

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

function calculate({ row, snapshot }: FiledVariant, scenario: Scenario, variantId?: string) {
  const id = variantId ?? row.get('PlanId');
  const result = evaluate({
    snapshot,
    countyFips: snapshot.countyFips,
    variantId: id,
    household: person,
    scenario,
  });
  if (result.status !== 'EVALUATED' || !result.care) throw new Error(`${id} was not evaluated`);
  const { deductible, copay, coinsurance } = result.care;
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
  };
}

const variantOf = ({ row, snapshot }: FiledVariant): PlanVariant => {
  const variant = snapshot.variants.find((item) => item.variantId === row.get('PlanId'));
  if (!variant) throw new Error(`${row.get('PlanId')} is not in the snapshot`);
  return variant;
};

/** The same plan with emergency care exempt from the deductible, if it is filed as due after it. */
function withExemptEmergencyCare(filed: FiledVariant): FiledVariant | null {
  const variant = variantOf(filed);
  const name = serviceMappings.EMERGENCY_ROOM.benefit ?? '';
  const benefit = variant.benefits[name];
  if (benefit?.terms?.status !== 'supported') return null;
  const { value } = benefit.terms;
  if (!('deductible' in value) || value.deductible !== 'after') return null;
  const terms = { status: 'supported', value: { ...value, deductible: 'exempt' } } as const;
  return {
    row: filed.row,
    snapshot: {
      ...filed.snapshot,
      variants: [{ ...variant, benefits: { ...variant.benefits, [name]: { ...benefit, terms } } }],
    },
  };
}

/** Each filed component is rounded, so each can overstate its amount by half a rounding step. */
const roundingSlack = 5_000n;

function findContradictions(
  filedVariant: FiledVariant,
  filed: Components,
  /** The scenarios to try with emergency care exempt. Empty when the result is already reproduced. */
  scenarios: readonly Scenario[],
): ContradictionId[] {
  const variant = variantOf(filedVariant);
  const [deductible, copay, coinsurance] = filed;
  /** Null when a limit that applies has no amount. */
  const limit = (limitType: LimitType, integrated: boolean): bigint | null => {
    const scopes: BenefitScope[] = integrated ? ['COMBINED'] : ['MEDICAL', 'DRUG'];
    const amounts = scopes.map(
      (scope) =>
        variant.limits.find(
          (item) =>
            item.limitType === limitType && item.coverage === 'INDIVIDUAL' && item.scope === scope,
        )?.cents ?? null,
    );
    return amounts.reduce<bigint | null>(
      (sum, amount) => (sum === null || amount === null ? null : sum + amount),
      0n,
    );
  };
  const terms = Object.values(variant.benefits).flatMap(({ terms }) => terms ?? []);
  // Terms the grammar cannot read may hold a copay or coinsurance, so they rule a finding out.
  const mayHave = (kinds: readonly string[]) =>
    terms.some((item) => item.status === 'unsupported' || kinds.includes(item.value.kind));
  const planDeductible = limit('DEDUCTIBLE', variant.deductiblesIntegrated);
  const planMoop = limit('MOOP', variant.moopIntegrated);
  const exempt = withExemptEmergencyCare(filedVariant);
  const deductibleAgrees = (plan: FiledVariant, scenario: Scenario) => {
    const { components } = calculate(plan, scenario);
    return components !== null && amountsAgree(deductible, components[0]);
  };
  const leftOutOfDeductible =
    exempt !== null &&
    scenarios.some(({ events }) => events.some(({ service }) => service === 'EMERGENCY_ROOM')) &&
    !scenarios.some((scenario) => deductibleAgrees(filedVariant, scenario)) &&
    scenarios.some((scenario) => deductibleAgrees(exempt, scenario));

  const found: ContradictionId[] = [];
  if (planDeductible !== null && deductible > planDeductible + roundingSlack)
    found.push('DEDUCTIBLE_ABOVE_PLAN_DEDUCTIBLE');
  if (copay > 0n && !mayHave(['copay', 'copayUntilDeductibleMet']))
    found.push('COPAY_WITHOUT_COPAY_TERMS');
  if (coinsurance > 0n && !mayHave(['coinsurance']))
    found.push('COINSURANCE_WITHOUT_COINSURANCE_TERMS');
  if (planMoop !== null && deductible + copay + coinsurance > planMoop + 3n * roundingSlack)
    found.push('TOTAL_ABOVE_PLAN_MOOP');
  if (leftOutOfDeductible) found.push('EMERGENCY_CARE_LEFT_OUT_OF_DEDUCTIBLE');
  return found;
}

/**
 * Compares calculated coverage examples with the ones issuers filed. A mismatch is explained only
 * when recalculating that result under a named convention reproduces the filed amounts. One set of
 * conventions has to serve all of an issuer's plans for an example.
 */
export function compareExamples(variants: readonly FiledVariant[]): ExampleResult[] {
  const issuers = [...new Set(variants.map(({ row }) => row.get('IssuerId')))].sort();
  return examples.flatMap(({ scenarioId, prefix, conventions }) => {
    const scenario = findScenario(scenarioId);
    if (!scenario) throw new Error(`No scenario ${scenarioId}`);
    const candidates = subsets(conventions)
      .filter((set) => set.length > 0)
      .sort((a, b) => a.length - b.length)
      .map((set) => ({
        ids: set.map((item) => item.id),
        scenario: applyConventions(scenario, set),
      }));
    return issuers.flatMap((issuerId) => {
      const entries = variants
        .filter(({ row }) => row.get('IssuerId') === issuerId)
        .map((variant) => {
          const filed: Components = [
            filedAmount(variant.row, `${prefix}Deductible`),
            filedAmount(variant.row, `${prefix}Copayment`),
            filedAmount(variant.row, `${prefix}Coinsurance`),
          ];
          const base = calculate(variant, scenario);
          const matches = base.components !== null && withinTolerance(filed, base.components);
          const reproducing =
            base.components === null || matches
              ? []
              : candidates.filter((candidate) => {
                  const { components } = calculate(variant, candidate.scenario);
                  return components !== null && withinTolerance(filed, components);
                });
          return { variant, filed, base, matches, reproducing };
        });
      const reproducedBy = (candidate: (typeof candidates)[number]) =>
        entries.filter(({ reproducing }) => reproducing.includes(candidate)).length;
      const chosen = candidates.reduce<(typeof candidates)[number] | null>(
        (best, candidate) =>
          reproducedBy(candidate) > (best ? reproducedBy(best) : 0) ? candidate : best,
        null,
      );
      return entries.map(({ variant, filed, base, matches, reproducing }): ExampleResult => {
        const variantId = variant.row.get('PlanId');
        const result = (classification: Classification, reasons: readonly string[] = []) => ({
          scenarioId,
          issuerId,
          variantId,
          classification,
          reasons,
          reproducedAloneBy: reproducing.flatMap(({ ids }) => (ids.length === 1 ? ids : [])),
          contradictions: findContradictions(
            variant,
            filed,
            matches || reproducing.length > 0
              ? []
              : [scenario, ...candidates.map((candidate) => candidate.scenario)],
          ),
          filed,
          calculated: base.components,
        });
        if (!base.components) return result('NOT_COMPARED', base.reasons);
        if (matches) return result('MATCH_WITHIN_TOLERANCE');
        const zeroCostSharing = variantId.replace(/-03$/, '-02');
        if (
          zeroCostSharing !== variantId &&
          variant.snapshot.variants.some((item) => item.variantId === zeroCostSharing)
        ) {
          const { components } = calculate(variant, scenario, zeroCostSharing);
          if (components && withinTolerance(filed, components))
            return result('MISMATCH_EXPLAINED', ['LIMITED_COST_SHARING_FILED_AS_ZERO']);
        }
        if (chosen && reproducing.includes(chosen)) {
          // Name only the conventions this result needs.
          const needed = reproducing.find(({ ids }) => ids.every((id) => chosen.ids.includes(id)));
          return result('MISMATCH_EXPLAINED', needed?.ids ?? chosen.ids);
        }
        return result('MISMATCH_UNEXPLAINED');
      });
    });
  });
}
