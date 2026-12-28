import type { CostSharing } from '@benefitiq/domain';
import { known, missing, total } from './amount.ts';
import type { AssumptionId } from './assumptions.ts';
import { charge, type Charge } from './charge.ts';
import { add, allocate, least, subtract, times, zero, type Cents } from './numeric.ts';
import {
  ambulanceBenefit,
  emergencyRoomBenefit,
  mappingFor,
  primaryCareBenefit,
  specialtyDrugBenefit,
  type ServiceMapping,
} from './services.ts';
import type {
  Amount,
  BenefitScope,
  CareEvent,
  Coverage,
  Household,
  LimitType,
  PlanBenefit,
  PlanVariant,
  ReasonCode,
} from './types.ts';

export type CoverageStatus = 'COVERED' | 'NOT_COVERED' | 'QUANTITY_LIMIT_EXCEEDED' | 'UNKNOWN';

export type LineResult =
  | ({
      readonly state: 'KNOWN';
      readonly planPayment: Cents;
      /** Cost sharing that counts toward the in-network out-of-pocket maximum. */
      readonly qualifying: Cents;
      readonly nonQualifying: Cents;
      readonly nonCovered: Cents;
    } & Charge)
  | { readonly state: 'UNKNOWN' | 'UNSUPPORTED'; readonly reason: ReasonCode };

export interface AccumulatorState {
  readonly limitType: LimitType;
  readonly scope: BenefitScope;
  /** A member id, or `FAMILY`. */
  readonly owner: string;
  readonly limit: Cents;
  /** The two differ after a service whose cost sharing is not known. */
  readonly atLeast: Cents;
  readonly atMost: Cents;
}

export interface Line {
  readonly id: string;
  readonly eventId: string;
  readonly memberId: string;
  readonly service: string;
  readonly benefit: string | null;
  readonly units: number;
  readonly allowedAmount: Cents;
  readonly coverage: CoverageStatus;
  readonly result: LineResult;
  /** The plan filed free text about this benefit that the engine does not read. */
  readonly hasUnreadExplanation: boolean;
  /** The member's and family's accumulators for this kind of benefit, after the service. */
  readonly accumulators: readonly AccumulatorState[];
}

export interface Simulation {
  readonly lines: readonly Line[];
  readonly allowedAmount: Cents;
  readonly planPayment: Amount;
  readonly deductible: Amount;
  readonly copay: Amount;
  readonly coinsurance: Amount;
  readonly qualifyingCostSharing: Amount;
  readonly nonQualifyingCostSharing: Amount;
  readonly memberCostSharing: Amount;
  readonly nonCoveredSpending: Amount;
}

interface Level {
  readonly limitType: LimitType;
  readonly scope: BenefitScope;
  readonly owner: string;
  readonly limit: Cents;
  low: Cents;
  high: Cents;
}

interface Outcome {
  readonly coverage: CoverageStatus;
  readonly result: LineResult;
}

const family = 'FAMILY';

/** The limits that apply to a plan's in-network services, by member, and what has accrued. */
class Accumulators {
  readonly #levels = new Map<string, Levels | null>();
  readonly #shared = new Map<string, Level>();
  readonly #variant: PlanVariant;
  readonly #single: boolean;

  constructor(variant: PlanVariant, memberCount: number) {
    this.#variant = variant;
    this.#single = memberCount === 1;
  }

  /** Null when the plan files do not give a limit the calculation needs. */
  levels(limitType: LimitType, scope: BenefitScope, memberId: string): Levels | null {
    const integrated =
      limitType === 'DEDUCTIBLE'
        ? this.#variant.deductiblesIntegrated
        : this.#variant.moopIntegrated;
    const applied = integrated ? 'COMBINED' : scope;
    const key = `${limitType}/${applied}/${memberId}`;
    const existing = this.#levels.get(key);
    if (existing !== undefined) return existing;
    const built = this.#build(limitType, applied, memberId);
    this.#levels.set(key, built);
    return built;
  }

  #build(limitType: LimitType, scope: BenefitScope, memberId: string): Levels | null {
    const filed = (coverage: Coverage) =>
      this.#variant.limits.find(
        (limit) =>
          limit.limitType === limitType && limit.scope === scope && limit.coverage === coverage,
      );
    const level = (owner: string, limit: Cents): Level => {
      const key = `${limitType}/${scope}/${owner}`;
      const found = this.#shared.get(key) ?? {
        limitType,
        scope,
        owner,
        limit,
        low: zero,
        high: zero,
      };
      this.#shared.set(key, found);
      return found;
    };
    if (this.#single) {
      const individual = filed('INDIVIDUAL');
      return individual && individual.cents !== null ? [level(memberId, individual.cents)] : null;
    }
    const person = filed('FAMILY_PER_PERSON');
    const group = filed('FAMILY_PER_GROUP');
    if (!person || !group || group.cents === null) return null;
    // A family plan without a per-person limit has only the shared one.
    const shared = level(family, group.cents);
    return person.cents === null ? [shared] : [level(memberId, person.cents), shared];
  }
}

type End = 'low' | 'high';

/** The limits on one kind of spending. There is always at least one. */
type Levels = readonly [Level, ...Level[]];

/** What is left under every limit when accruals are at one end, except one level at its other end. */
const leftAt = ([first, ...rest]: Levels, end: End, except?: Level): Cents => {
  const other = end === 'low' ? 'high' : 'low';
  const left = (level: Level) => subtract(level.limit, level[level === except ? other : end]);
  return least(left(first), ...rest.map(left));
};

/** A service of unknown cost may have added anything up to its allowed amount. */
function widen(levels: Iterable<Level>, allowed: Cents): void {
  for (const level of levels) level.high = least(level.limit, add(level.high, allowed));
}

const sameCharge = (a: Charge, b: Charge) =>
  a.deductible === b.deductible && a.copay === b.copay && a.coinsurance === b.coinsurance;

interface LimitCheck {
  readonly coveredUnits: number;
  readonly unmodeled: boolean;
}

const limitUnits: Record<string, ServiceMapping['unit']> = {
  'Visit(s)': 'VISIT',
  'Exam(s)': 'VISIT',
  Days: 'DAY',
  'Item(s)': 'ITEM',
};

function checkQuantity(
  benefit: PlanBenefit,
  mapping: ServiceMapping,
  units: number,
  used: number,
): LimitCheck {
  const unmodeled = { coveredUnits: 0, unmodeled: true };
  if (!benefit.quantityLimit) return { coveredUnits: units, unmodeled: false };
  const quantity = /^(\d{1,6})(?:\.0+)?$/.exec(benefit.quantityLimit.quantity);
  const unit = /^(\S+) per (.+)$/.exec(benefit.quantityLimit.unit);
  const period = unit?.[2] ?? '';
  if (!quantity || limitUnits[unit?.[1] ?? ''] !== mapping.unit) return unmodeled;
  const perStay = period === 'Stay' || period === 'Admission';
  const left = Number.parseInt(quantity[1] ?? '', 10) - (perStay ? 0 : used);
  const coveredUnits = Math.max(0, Math.min(units, left));
  if (coveredUnits === units) return { coveredUnits, unmodeled: false };
  // Item limits are filed without saying which items they cover, and other periods are undefined.
  const measurable = perStay || period === 'Year' || /^\d+ Years$/.test(period);
  return mapping.unit === 'ITEM' || !measurable ? unmodeled : { coveredUnits, unmodeled: false };
}

/** Repeated visits, fills and items are priced one at a time. A stay is priced as a whole. */
function expand(event: CareEvent, assume: (id: AssumptionId) => void): CareEvent[] {
  if (event.units === 1 || mappingFor(event.service)?.unit === 'DAY') return [event];
  assume('UNIT_SPLIT');
  return allocate(
    event.allowedAmount,
    Array.from({ length: event.units }, () => 1n),
  ).map((allowedAmount, index) => ({
    ...event,
    id: `${event.id}#${String(index + 1)}`,
    units: 1,
    allowedAmount,
  }));
}

/** Why services of one encounter share a copay. Null when each service has its own. */
function sharedCopay(benefit: string, { unit }: ServiceMapping): AssumptionId | null {
  if (unit === 'DAY') return 'ENCOUNTER_COPAY_ONCE';
  return benefit === emergencyRoomBenefit || benefit === ambulanceBenefit
    ? 'ONE_COPAY_PER_VISIT'
    : null;
}

/** Expects a household and events that have passed validation. */
export function simulate(
  variant: PlanVariant,
  household: Household,
  events: readonly CareEvent[],
  assume: (id: AssumptionId) => void,
): Simulation {
  const accumulators = new Accumulators(variant, household.members.length);
  const unitsUsed = new Map<string, number>();
  const uncertainUse = new Set<string>();
  const encounters = new Map<string, { left: Cents; uncertain: boolean }>();
  assume('ONE_PERSON_USES_INDIVIDUAL_LIMITS');

  function price(
    event: CareEvent,
    mapping: ServiceMapping,
    benefit: PlanBenefit,
    terms: CostSharing,
  ): Outcome {
    const { memberId } = event;
    const usageKey = `${memberId}\n${benefit.name}`;
    const used = unitsUsed.get(usageKey) ?? 0;
    unitsUsed.set(usageKey, used + event.units);

    const countsUse =
      benefit.quantityLimit !== null ||
      (benefit.name === primaryCareBenefit && (variant.modifiers?.freePrimaryCareVisits ?? 0) > 0);
    if (countsUse && uncertainUse.has(usageKey)) return unpriced('UNKNOWN', 'PRIOR_USE_UNCERTAIN');
    if (benefit.quantityLimit) assume('QUANTITY_LIMIT_USE');
    const { coveredUnits, unmodeled } = checkQuantity(benefit, mapping, event.units, used);
    if (unmodeled) return unpriced('UNSUPPORTED', 'QUANTITY_LIMIT_NOT_MODELED');
    if (coveredUnits > 0 && coveredUnits < event.units) assume('QUANTITY_LIMIT_SPLIT');
    const [allowed = zero, nonCovered = zero] = allocate(event.allowedAmount, [
      BigInt(coveredUnits),
      BigInt(event.units - coveredUnits),
    ]);
    const coverage = coveredUnits === event.units ? 'COVERED' : 'QUANTITY_LIMIT_EXCEEDED';
    const settle = (paid: Charge, qualifying: Cents): Outcome => {
      const costSharing = add(paid.deductible, paid.copay, paid.coinsurance);
      return {
        coverage,
        result: {
          state: 'KNOWN',
          deductible: paid.deductible,
          copay: paid.copay,
          coinsurance: paid.coinsurance,
          planPayment: subtract(allowed, costSharing),
          qualifying,
          nonQualifying: subtract(costSharing, qualifying),
          nonCovered,
        },
      };
    };
    const free = { deductible: zero, copay: zero, coinsurance: zero };
    if (coveredUnits === 0) return settle(free, zero);

    const { modifiers } = variant;
    if (benefit.name === primaryCareBenefit) {
      if (!modifiers) return unpriced('UNKNOWN', 'MODIFIERS_NOT_LOADED');
      if (modifiers.primaryCareCopayVisits > 0)
        return unpriced('UNSUPPORTED', 'PRIMARY_CARE_COPAY_VISITS_NOT_MODELED');
      if (modifiers.freePrimaryCareVisits > 0) assume('FREE_VISITS_PER_MEMBER');
      if (used < modifiers.freePrimaryCareVisits) return settle(free, zero);
    }
    if (benefit.name === specialtyDrugBenefit && terms.kind === 'coinsurance') {
      if (!modifiers) return unpriced('UNKNOWN', 'MODIFIERS_NOT_LOADED');
      if (modifiers.specialtyDrugMaximum !== null)
        return unpriced('UNSUPPORTED', 'SPECIALTY_DRUG_MAXIMUM_NOT_MODELED');
    }

    let copayDue: Cents = zero;
    let encounter: { left: Cents; uncertain: boolean } | undefined;
    if (terms.kind === 'copay' || terms.kind === 'copayUntilDeductibleMet') {
      let count = 1;
      if (terms.unit === 'day') {
        if (!modifiers) return unpriced('UNKNOWN', 'MODIFIERS_NOT_LOADED');
        const maximum = modifiers.inpatientCopayMaximumDays;
        if (maximum > 0) assume('INPATIENT_DAY_MAXIMUM_SCOPE');
        count = maximum > 0 ? Math.min(coveredUnits, maximum) : coveredUnits;
      }
      copayDue = times(terms.cents as Cents, BigInt(count));
      const shared = sharedCopay(benefit.name, mapping);
      if (event.encounterId !== undefined && shared) {
        assume(shared);
        const key = `${usageKey}\n${event.encounterId}`;
        encounter = encounters.get(key) ?? { left: copayDue, uncertain: false };
        encounters.set(key, encounter);
        if (encounter.uncertain) return unpriced('UNKNOWN', 'ENCOUNTER_COPAY_UNCERTAIN');
        copayDue = encounter.left;
      }
      if (terms.kind === 'copayUntilDeductibleMet' || terms.deductible === 'with')
        assume('COPAY_NOT_IN_DEDUCTIBLE');
      else if (terms.deductible === 'after') assume('DEDUCTIBLE_THEN_COPAY');
    }
    if (terms.kind === 'coinsurance') assume('COINSURANCE_ROUNDING');

    if (benefit.excludedFromMoop === null) return unpriced('UNKNOWN', 'MOOP_TREATMENT_NOT_FILED');
    const qualifies = !benefit.excludedFromMoop;
    const usesDeductible = 'deductible' in terms ? terms.deductible !== 'exempt' : true;
    // Undefined when the limit does not apply, and null when the plan did not file it.
    const deductibles = usesDeductible
      ? accumulators.levels('DEDUCTIBLE', mapping.scope, memberId)
      : undefined;
    const maximums = qualifies ? accumulators.levels('MOOP', mapping.scope, memberId) : undefined;
    if (deductibles === null || maximums === null) return unpriced('UNKNOWN', 'LIMIT_NOT_FILED');
    if (!qualifies && usesDeductible) assume('EXCLUDED_BENEFIT_DEDUCTIBLE');

    // An uncertain accumulator is tried at both ends. The charge is known only if they agree.
    const chargeAt = (deductibleEnd: End, moopEnd: End, except?: Level) =>
      charge(terms, {
        allowed,
        deductibleLeft: deductibles ? leftAt(deductibles, deductibleEnd, except) : zero,
        moopLeft: maximums ? leftAt(maximums, moopEnd, except) : null,
        copayDue,
      });
    const first = chargeAt('low', 'low');
    const corners = [
      first,
      chargeAt('low', 'high'),
      chargeAt('high', 'low'),
      chargeAt('high', 'high'),
    ];

    // A level ends lowest when it starts lowest and every other level leaves the least room.
    const advance = (levels: Levels | undefined, amount: (paid: Charge) => Cents) =>
      (levels ?? []).map((level) => {
        const low = add(level.low, amount(chargeAt('high', 'high', level)));
        const high = add(level.high, amount(chargeAt('low', 'low', level)));
        return () => {
          level.low = low;
          level.high = high;
        };
      });
    const updates = [
      ...advance(deductibles, (paid) => paid.deductible),
      ...advance(maximums, (paid) => add(paid.deductible, paid.copay, paid.coinsurance)),
    ];
    for (const update of updates) update();

    const agreed = corners.every((paid) => sameCharge(paid, first));
    if (encounter) {
      if (corners.every((paid) => paid.uncappedCopay === first.uncappedCopay))
        encounter.left = subtract(encounter.left, first.uncappedCopay);
      else encounter.uncertain = true;
    }
    if (!agreed) return { coverage, result: { state: 'UNKNOWN', reason: 'ACCUMULATOR_UNCERTAIN' } };
    const paid = add(first.deductible, first.copay, first.coinsurance);
    if (maximums && paid > 0n && leftAt(maximums, 'low') === 0n)
      assume('LIMIT_REACHED_MID_SERVICE');
    return settle(first, qualifies ? paid : zero);
  }

  const unpriced = (
    state: 'UNKNOWN' | 'UNSUPPORTED',
    reason: ReasonCode,
    coverage: CoverageStatus = 'COVERED',
  ): Outcome => ({ coverage, result: { state, reason } });

  function resolve(event: CareEvent, mapping: ServiceMapping | undefined): Outcome {
    if (!mapping) return unpriced('UNKNOWN', 'SERVICE_NOT_MAPPED', 'UNKNOWN');
    const notCovered: Outcome = {
      coverage: 'NOT_COVERED',
      result: {
        state: 'KNOWN',
        planPayment: zero,
        deductible: zero,
        copay: zero,
        coinsurance: zero,
        qualifying: zero,
        nonQualifying: zero,
        nonCovered: event.allowedAmount,
      },
    };
    if (mapping.benefit === null) return notCovered;
    const benefit = Object.hasOwn(variant.benefits, mapping.benefit)
      ? variant.benefits[mapping.benefit]
      : undefined;
    if (!benefit) return unpriced('UNKNOWN', 'BENEFIT_NOT_FILED', 'UNKNOWN');
    if (event.network !== 'IN_TIER_1') {
      uncertainUse.add(`${event.memberId}\n${benefit.name}`);
      return unpriced(
        'UNSUPPORTED',
        'NETWORK_NOT_MODELED',
        benefit.covered ? 'COVERED' : 'UNKNOWN',
      );
    }
    if (!benefit.covered) return notCovered;
    if (!benefit.terms) return unpriced('UNKNOWN', 'BENEFIT_NOT_FILED');
    if (benefit.terms.status === 'unsupported')
      return unpriced('UNSUPPORTED', benefit.terms.reason);
    if (benefit.terms.value.kind === 'noSeparateTier')
      return unpriced('UNSUPPORTED', 'UNRECOGNIZED_FORM');
    return price(event, mapping, benefit, benefit.terms.value);
  }

  const lines = events
    .toSorted((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))
    .flatMap((event) =>
      expand(event, assume).map((unit): Line => {
        const mapping = mappingFor(unit.service);
        const { coverage, result } = resolve(unit, mapping);
        // An unmapped service could belong to either kind of benefit.
        const scopes = mapping ? [mapping.scope] : (['MEDICAL', 'DRUG'] as const);
        const touched = new Set(
          scopes.flatMap((scope) =>
            (['DEDUCTIBLE', 'MOOP'] as const).flatMap(
              (type) => accumulators.levels(type, scope, unit.memberId) ?? [],
            ),
          ),
        );
        if (result.state !== 'KNOWN' && result.reason !== 'ACCUMULATOR_UNCERTAIN')
          widen(touched, unit.allowedAmount);
        return {
          id: unit.id,
          eventId: event.id,
          memberId: unit.memberId,
          service: unit.service,
          benefit: mapping?.benefit ?? null,
          units: unit.units,
          allowedAmount: unit.allowedAmount,
          coverage,
          result,
          hasUnreadExplanation:
            mapping?.benefit != null &&
            Object.hasOwn(variant.benefits, mapping.benefit) &&
            variant.benefits[mapping.benefit]?.hasExplanation === true,
          accumulators: [...touched].map(({ limitType, scope, owner, limit, low, high }) => ({
            limitType,
            scope,
            owner,
            limit,
            atLeast: low,
            atMost: high,
          })),
        };
      }),
    );

  const sum = (pick: (result: Extract<LineResult, { state: 'KNOWN' }>) => Cents): Amount =>
    total(
      lines.map(({ id, result }) =>
        result.state === 'KNOWN' ? known(pick(result)) : missing(result.state, id, result.reason),
      ),
    );
  return {
    lines,
    allowedAmount: add(...lines.map((line) => line.allowedAmount)),
    planPayment: sum((result) => result.planPayment),
    deductible: sum((result) => result.deductible),
    copay: sum((result) => result.copay),
    coinsurance: sum((result) => result.coinsurance),
    qualifyingCostSharing: sum((result) => result.qualifying),
    nonQualifyingCostSharing: sum((result) => result.nonQualifying),
    memberCostSharing: sum((result) => add(result.qualifying, result.nonQualifying)),
    nonCoveredSpending: sum((result) => result.nonCovered),
  };
}
