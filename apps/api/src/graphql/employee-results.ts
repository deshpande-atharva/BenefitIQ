import { toEmployerRecord, type PolicyVersion } from '@benefitiq/database/runtime';
import {
  cents,
  compareForEmployee,
  employeeTest,
  evaluateForEmployee,
  findScenario,
  netCostOf,
  offerIn,
  ownInputs,
  toExactJson,
  validateHousehold,
  type ComparisonChoices,
  type EmployeePtcAffordability,
  type EmployerRecord,
  type Invalid,
  type MonthlyOffer,
  type OwnInputs,
  type OwnRecord,
  type PlanSnapshot,
  type Problem,
  type Worksite,
} from '@benefitiq/rules';
import { resultHash } from '@benefitiq/rules/hash';
import {
  gapOf,
  missingAmount,
  presentAmount,
  presentAssumptions,
  presentComparison,
  presentEvaluation,
  presentGaps,
  presentReversal,
  type GapView,
} from '@benefitiq/rules/present';
import { tenantPrincipalOf, type RequestContext } from './context.ts';
import { amounts, selectEmployees } from './employees.ts';
import type {
  MyAffordability,
  MyComparison,
  MyComparisonInput,
  MyHouseholdInput,
  MyNetCost,
  MyNetCostInput,
  MyOffer,
  MyPlanDetail,
  MyPlanDetailInput,
  PrivateRecord,
} from './generated.ts';
import { badInput, checkPlanYear, policyFor, stampOf, yearOfMonth } from './inputs.ts';

const readOwn = async (context: RequestContext) => {
  const principal = tenantPrincipalOf(context);
  const id = principal.employeeId ?? '';
  return context.database.withTenant(principal, async (trx) => ({
    row: await selectEmployees(trx).where('id', '=', id).executeTakeFirstOrThrow(),
    own: await trx
      .selectFrom('app.employee_private')
      .select(['household_income', 'household_members', 'residence'])
      .where('employee_id', '=', id)
      .executeTakeFirstOrThrow(),
  }));
};
type OwnRows = Awaited<ReturnType<typeof readOwn>>;

const presentPrivate = ({ row, own }: OwnRows): PrivateRecord => ({
  householdIncome: amounts(own.household_income),
  householdMembers: own.household_members.map(({ from, value }) => ({
    from,
    members: value.map((member) =>
      member.relationship === 'SELF' ? { ...member, dateOfBirth: row.date_of_birth } : member,
    ),
  })),
  residence: own.residence.map(({ from, value }) => ({ from, ...value })),
});

export async function readMe(context: RequestContext) {
  const rows = await readOwn(context);
  return { employee: rows.row, private: presentPrivate(rows) };
}

/** The private record in the engine's form, as it stands in one month. */
const ownRecordFor = ({ own }: OwnRows, month: string): OwnRecord => ({
  usesTobacco:
    own.household_members
      .findLast(({ from }) => from <= month)
      ?.value.find(({ relationship }) => relationship === 'SELF')?.usesTobacco ?? false,
  dependents: own.household_members.map(({ from, value }) => ({
    from,
    value: value.flatMap((member, index) =>
      member.relationship === 'SELF' ? [] : [{ ...member, id: `dependent-${String(index)}` }],
    ),
  })),
  residence: own.residence,
  householdIncome: own.household_income.map(({ from, value }) => ({
    from,
    value: cents(BigInt(value)),
  })),
});

const laterOf = (first: string, second: string) => (first > second ? first : second);

interface Standing {
  readonly rows: OwnRows;
  readonly policy: PolicyVersion | null;
  readonly worksites: readonly Worksite[];
  readonly record: EmployerRecord;
}

async function readStanding(context: RequestContext, month: string): Promise<Standing> {
  const policy = await policyFor(context.loaders, month);
  const worksites = await context.loaders.worksites();
  const rows = await readOwn(context);
  return { rows, policy, worksites, record: toEmployerRecord(rows.row) };
}

const offerOf = ({ policy, worksites, record }: Standing, month: string) =>
  policy &&
  offerIn(
    policy.policy,
    record,
    { planYearStartsOn: policy.terms.planYearStartsOn, worksites },
    month,
  );

export async function loadOffer(context: RequestContext, planYear: number): Promise<MyOffer> {
  const policy = await context.loaders.policies.load(checkPlanYear(planYear));
  const worksites = await context.loaders.worksites();
  const rows = await readOwn(context);
  return presentOffer({
    rows,
    policy,
    worksites,
    record: toEmployerRecord(rows.row),
  });
}

function presentOffer(standing: Standing): MyOffer {
  const { policy, record } = standing;
  const empty = {
    className: null,
    startsOn: null,
    selfOnlyMonthly: null,
    householdMonthly: null,
    age: null,
    dependentCount: null,
    policy: policy && stampOf(policy),
  };
  if (!policy) return { ...empty, state: 'NO_PUBLISHED_POLICY' };
  const startsOn = laterOf(record.ichraEffectiveOn, policy.terms.planYearStartsOn);
  const found = offerOf(standing, startsOn);
  if (!found) return { ...empty, state: 'NO_CLASS' };
  const className = policy.policy.classes.find(({ id }) => id === found.classId)?.name ?? null;
  if (!found.offer) return { ...empty, state: 'NOT_OFFERED', className };
  return {
    ...empty,
    state: 'OFFERED',
    className,
    startsOn,
    selfOnlyMonthly: String(found.offer.selfOnlyMonthly),
    householdMonthly: String(found.offer.householdMonthly),
    age: found.offer.member.age,
    dependentCount: found.offer.member.dependents,
  };
}

/** What the tests and the comparison need for a month, or why there is none. */
type Setting =
  | { readonly gaps: readonly GapView[]; readonly policy: PolicyVersion | null }
  | {
      readonly gaps: null;
      readonly policy: PolicyVersion;
      readonly offer: MonthlyOffer;
      readonly own: OwnRecord;
      readonly test: EmployeePtcAffordability | Invalid;
      readonly snapshot: PlanSnapshot | null;
    };

async function settingFor(context: RequestContext, month: string): Promise<Setting> {
  const year = yearOfMonth(month);
  const standing = await readStanding(context, month);
  const { policy } = standing;
  if (!policy) return { gaps: [gapOf('offer', 'NO_PUBLISHED_POLICY')], policy };
  const offer = offerOf(standing, month)?.offer;
  if (!offer) return { gaps: [gapOf('offer', 'NO_ICHRA_OFFER')], policy };
  const own = ownRecordFor(standing.rows, month);
  const countyFips = own.residence.findLast(({ from }) => from <= month)?.value.countyFips;
  const snapshot = countyFips
    ? await context.loaders.snapshots.load({ planYear: year, countyFips })
    : null;
  // The test looks at the offer before the employee decides.
  const test = employeeTest(offer, own, 'UNDECIDED', snapshot);
  return { gaps: null, policy, offer, own, test, snapshot };
}

const testHeading = {
  testType: 'EMPLOYEE_PREMIUM_TAX_CREDIT',
  label: 'Estimate from synthetic household data',
} as const;

function presentTest(setting: Setting): MyAffordability {
  const empty = {
    ...testHeading,
    state: 'UNKNOWN',
    affordable: null,
    lcspMonthly: null,
    allowanceMonthly: null,
    requiredContributionMonthly: null,
    highestAffordableMonthly: null,
    consequence: null,
    premiumTaxCredit: missingAmount(gapOf('premiumTaxCredit', 'PTC_ESTIMATE_NOT_MODELED')),
    assumptions: [],
    stamp: null,
  } as const;
  if (setting.gaps) return { ...empty, gaps: setting.gaps };
  const { test, policy } = setting;
  if (test.status === 'INVALID')
    return { ...empty, gaps: test.problems.map(({ path }) => gapOf(path, 'RECORD_INCOMPLETE')) };
  const { outcome, stamp } = test;
  const { lcsp } = stamp;
  const known = outcome.state === 'KNOWN' ? outcome : null;
  return {
    ...testHeading,
    state: outcome.state,
    gaps: outcome.state === 'KNOWN' ? [] : presentGaps(outcome.gaps),
    affordable: known?.affordableForEmployee ?? null,
    lcspMonthly: known && String(known.lcspMonthly),
    allowanceMonthly: known && String(known.allowanceMonthly),
    requiredContributionMonthly: known && String(known.requiredContributionMonthly),
    highestAffordableMonthly: known && String(known.highestPassingContributionMonthly),
    consequence: test.consequence,
    premiumTaxCredit: presentAmount(test.premiumTaxCredit),
    assumptions: presentAssumptions(test.assumptions),
    stamp: {
      ...stamp,
      lcsp: lcsp?.kind === 'DERIVED_FROM_PLAN_DATA' ? lcsp : null,
      policy: stampOf(policy),
    },
  };
}

export const loadAffordability = async (context: RequestContext, month: string) =>
  presentTest(await settingFor(context, month));

const choicesOf = (
  input: Pick<MyComparisonInput, 'multiplier' | 'decision' | 'variation'>,
  scenarioIds: readonly string[],
): ComparisonChoices => ({
  scenarioIds,
  multiplier: input.multiplier,
  decision: input.decision,
  variation: input.variation ?? null,
});

/** The engine names the caller's choices by these paths. Any other problem is in the record. */
const choicePaths = new Set(['multiplier', 'scenarioIds']);

function gapsOrBadInput(problems: readonly Problem[]): GapView[] {
  if (problems.some(({ path }) => choicePaths.has(path))) throw badInput(problems);
  return problems.map(({ path }) => gapOf(path, 'RECORD_INCOMPLETE'));
}

type Ready =
  | { readonly gaps: readonly GapView[]; readonly policy: PolicyVersion | null }
  | {
      readonly gaps: null;
      readonly policy: PolicyVersion;
      readonly own: OwnInputs;
      readonly snapshot: PlanSnapshot;
    };

async function readyFor(context: RequestContext, month: string): Promise<Ready> {
  const setting = await settingFor(context, month);
  if (setting.gaps) return setting;
  const { offer, own, test, snapshot, policy } = setting;
  if (!snapshot) return { gaps: [gapOf('plans', 'PLAN_DATA_NOT_LOADED')], policy };
  return { gaps: null, policy, snapshot, own: ownInputs(offer, own, test) };
}

export async function loadComparison(
  context: RequestContext,
  input: MyComparisonInput,
): Promise<MyComparison> {
  const ready = await readyFor(context, input.month);
  const policy = ready.policy && stampOf(ready.policy);
  const empty = (gaps: readonly GapView[]): MyComparison => ({
    state: 'UNKNOWN',
    gaps,
    resultHash: null,
    premiumBasis: null,
    plans: [],
    scenarios: [],
    excluded: [],
    reversalCount: 0,
    policy,
  });
  if (ready.gaps) return empty(ready.gaps);
  const result = compareForEmployee(ready.snapshot, ready.own, choicesOf(input, input.scenarioIds));
  if (result.status === 'INVALID') return empty(gapsOrBadInput(result.problems));
  return { ...presentComparison(result, ready.snapshot, await resultHash(result)), policy };
}

export async function loadReversal(
  context: RequestContext,
  input: MyComparisonInput,
  first: string,
  second: string,
) {
  const ready = await readyFor(context, input.month);
  if (ready.gaps) return null;
  const result = compareForEmployee(ready.snapshot, ready.own, choicesOf(input, input.scenarioIds));
  if (result.status === 'INVALID') {
    gapsOrBadInput(result.problems);
    return null;
  }
  const compared = new Set(result.comparison.worstCases.map(({ variantId }) => variantId));
  return first !== second && compared.has(first) && compared.has(second)
    ? presentReversal(result, first, second)
    : null;
}

export async function loadPlanDetail(
  context: RequestContext,
  variantId: string,
  input: MyPlanDetailInput,
): Promise<MyPlanDetail | null> {
  const scenario = findScenario(input.scenarioId);
  if (!scenario) throw badInput([{ path: 'scenarioId', message: 'is not a published scenario' }]);
  const ready = await readyFor(context, input.month);
  if (ready.gaps) return null;
  const variant = ready.snapshot.variants.find((item) => item.variantId === variantId);
  if (!variant) return null;
  const result = evaluateForEmployee(ready.snapshot, ready.own, variantId, {
    ...choicesOf(input, []),
    scenarioId: scenario.id,
  });
  if (result.status === 'INVALID') {
    gapsOrBadInput(result.problems);
    return null;
  }
  return {
    ...presentEvaluation(result, variant, scenario, await resultHash(result)),
    policy: stampOf(ready.policy),
  };
}

export async function loadNetCost(
  context: RequestContext,
  input: MyNetCostInput,
): Promise<MyNetCost> {
  const { variantId, decision } = input;
  const heading = {
    testType: 'ILLUSTRATIVE_NET_COST',
    label: 'Illustration only. This is not an affordability determination.',
    variantId,
    decision,
  };
  const empty = (gaps: readonly GapView[]): MyNetCost => {
    const amount = missingAmount(...gaps);
    return {
      ...heading,
      grossMonthly: amount,
      allowanceUsedMonthly: amount,
      netMonthly: amount,
      netAnnual: amount,
      monthsInAnnual: null,
      assumptions: [],
      stamp: null,
    };
  };
  const setting = await settingFor(context, input.month);
  if (setting.gaps) return empty(setting.gaps);
  const { offer, own, test, snapshot, policy } = setting;
  const result = netCostOf(
    offer,
    own,
    { variantId, decision, variation: input.variation ?? null },
    test,
    snapshot,
  );
  if (result.status === 'INVALID')
    return empty(result.problems.map(({ path }) => gapOf(path, 'RECORD_INCOMPLETE')));
  return {
    ...heading,
    grossMonthly: presentAmount(result.grossMonthly),
    allowanceUsedMonthly: presentAmount(result.allowanceUsedMonthly),
    netMonthly: presentAmount(result.netMonthly),
    netAnnual: presentAmount(result.netAnnual),
    monthsInAnnual: result.monthsInAnnual,
    assumptions: presentAssumptions(result.assumptions),
    stamp: { ...result.stamp, policy: stampOf(policy) },
  };
}

export async function loadComparisonData(context: RequestContext, month: string) {
  const ready = await readyFor(context, month);
  if (ready.gaps) return { state: 'UNKNOWN' as const, gaps: ready.gaps, data: null };
  const { snapshot, own } = ready;
  return { state: 'KNOWN' as const, gaps: [], data: toExactJson({ snapshot, own }) };
}

/** Ten million dollars. A larger income is an input error. */
const largestIncome = 1_000_000_000n;

function householdProblems(input: MyHouseholdInput, dateOfBirth: string): Problem[] {
  const problems: Problem[] = [];
  if (
    !/^\d{1,12}$/.test(input.annualIncomeCents) ||
    BigInt(input.annualIncomeCents) > largestIncome
  )
    problems.push({ path: 'annualIncomeCents', message: 'must be from $0 to $10,000,000' });
  const checked = validateHousehold(
    {
      coverageEffectiveOn: input.from,
      members: [
        { id: 'self', relationship: 'SELF', dateOfBirth, usesTobacco: input.usesTobacco },
        ...input.dependents.map((dependent, index) => ({ ...dependent, id: String(index) })),
      ],
    },
    yearOfMonth(input.from, 'from'),
  );
  for (const { path, message } of checked) {
    // The first member is the employee, whose birth date is not part of the input.
    const place = /^members\.(\d+)\.(\w+)$/.exec(path);
    const index = Number(place?.[1] ?? 0) - 1;
    problems.push(
      place && index >= 0
        ? { path: `dependents.${String(index)}.${place[2] ?? ''}`, message }
        : { path: 'dependents', message },
    );
  }
  return problems;
}

/** A change replaces what was recorded for its month and later ones. Earlier months stay. */
const changedFrom = <T>(
  history: readonly { readonly from: string; readonly value: T }[],
  from: string,
  value: T,
) => [...history.filter((entry) => entry.from < from), { from, value }];

export async function updateHousehold(context: RequestContext, input: MyHouseholdInput) {
  yearOfMonth(input.from, 'from');
  const principal = tenantPrincipalOf(context);
  const id = principal.employeeId ?? '';
  const problems = await context.database.withTenant(principal, async (trx) => {
    const { date_of_birth: dateOfBirth } = await selectEmployees(trx)
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    const found = householdProblems(input, dateOfBirth);
    if (found.length > 0) return found;
    // The lock keeps two edits from each dropping what the other wrote.
    const current = await trx
      .selectFrom('app.employee_private')
      .select(['household_income', 'household_members'])
      .where('employee_id', '=', id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const members = [
      { relationship: 'SELF' as const, usesTobacco: input.usesTobacco },
      ...input.dependents.map(({ relationship, dateOfBirth: born, usesTobacco }) => ({
        relationship,
        dateOfBirth: born,
        usesTobacco,
      })),
    ];
    await trx
      .updateTable('app.employee_private')
      .set({
        household_income: JSON.stringify(
          changedFrom(current.household_income, input.from, input.annualIncomeCents),
        ),
        household_members: JSON.stringify(
          changedFrom(current.household_members, input.from, members),
        ),
      })
      .where('employee_id', '=', id)
      .execute();
    await trx
      .insertInto('app.audit_event')
      .values({
        tenant_id: principal.membership.tenantId,
        actor_user_id: principal.userId,
        action: 'UPDATE_HOUSEHOLD',
        entity_type: 'EMPLOYEE',
        entity_id: id,
        request_id: context.requestId,
      })
      .execute();
    return [];
  });
  // Read again after the commit, so the results follow from what is stored.
  const setting = await settingFor(context, input.from);
  const standing = await readStanding(context, input.from);
  return {
    saved: problems.length === 0,
    problems,
    private: presentPrivate(standing.rows),
    affordability: presentTest(setting),
    offer: presentOffer(standing),
  };
}
