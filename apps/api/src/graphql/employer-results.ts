import type { PolicyVersion } from '@benefitiq/database/runtime';
import {
  assessEmployer,
  classRules,
  engineVersion,
  permittedCriteria,
  safeHarborNotice,
  validateForEmployer,
  type ClassCriterion,
  type EmployerAssessment,
  type EmployerSafeHarborAffordability,
  type Invalid,
  type LocationBasis,
} from '@benefitiq/rules';
import { gapOf, presentAssumptions, presentGaps, type GapView } from '@benefitiq/rules/present';
import type { RequestContext } from './context.ts';
import type {
  ClassCounts,
  ClassSummary,
  ClassViolation,
  IncomeProxy,
  PublishedPolicy,
  SafeHarborResult,
  SafeHarborRow,
  WorkforceSafeHarbors,
} from './generated.ts';
import { decodeId } from './ids.ts';
import { badInput, checkPlanYear, policyFor, stampOf } from './inputs.ts';

/** Their employees are read when a query asks for them. */
export type ViolationSource = Omit<ClassViolation, 'employees'> & {
  readonly employeeIds: readonly string[];
};
export type SafeHarborRowSource = Omit<SafeHarborRow, 'employee'> & {
  readonly employeeId: string;
};

const criterionTexts = {
  FULL_TIME: 'Full-time employees',
  PART_TIME: 'Part-time employees',
  SALARIED: 'Salaried employees',
  NON_SALARIED: 'Employees who are not salaried, such as hourly employees',
  SEASONAL: 'Seasonal employees',
  WAITING_PERIOD: 'Employees who have not completed a waiting period',
  NON_RESIDENT_ALIEN: 'Nonresident aliens without income from sources in the United States',
  TEMPORARY_PLACEMENT: 'Temporary employees of a staffing firm',
} as const;

function describe(criterion: ClassCriterion): string {
  if (criterion.kind === 'OTHER') return criterion.description;
  const text =
    criterion.kind === 'RATING_AREA'
      ? `Employees whose primary worksite is in rating area ${criterion.areas.join(', ')}`
      : criterion.kind === 'COLLECTIVE_BARGAINING'
        ? `Employees covered by the collective bargaining agreement of ${criterion.unit}`
        : criterionTexts[criterion.kind];
  return criterion.excluded ? `Everyone except: ${text}` : text;
}

const presentCriterion = (criterion: ClassCriterion) => ({
  kind: criterion.kind,
  description: describe(criterion),
  source:
    criterion.kind === 'OTHER' ? null : `26 CFR 54.9802-4${permittedCriteria[criterion.kind]}`,
});

const employerFor = async ({ loaders }: RequestContext, { terms }: PolicyVersion) => {
  const worksites = await loaders.worksites();
  const { records } = await loaders.workforce();
  return { ...terms, worksites, employees: records };
};

export async function loadPublishedPolicy(
  context: RequestContext,
  planYear: number,
): Promise<
  | (Omit<PublishedPolicy, 'validation'> & {
      validation: Omit<PublishedPolicy['validation'], 'violations'> & {
        violations: ViolationSource[];
      };
    })
  | null
> {
  const version = await context.loaders.policies.load(checkPlanYear(planYear));
  if (!version) return null;
  const { policy, terms, lookBack } = version;
  const validation = validateForEmployer(policy, await employerFor(context, version));
  const checked = validation.status === 'VALIDATED' ? validation : null;
  const nameOf = (id: string | null) => policy.classes.find((item) => item.id === id)?.name ?? null;
  return {
    stamp: stampOf(version),
    definitions: policy.definitions,
    employeesExpected: terms.employeesExpected,
    precedingYearFullTimeEquivalents: terms.precedingYearFullTimeEquivalents,
    lookBack,
    povertyGuidelineYear: terms.povertyGuideline.year,
    classes: policy.classes.map((item) => ({
      id: item.id,
      name: item.name,
      criteria: item.criteria.map(presentCriterion),
      groupPlanOffered: item.groupPlanOffered,
      ichraOffered: item.ichraOffered,
      ichraForHiresFrom: item.ichraForHiresFrom,
      allowances: item.allowances.map(({ fromAge, dependents, monthly }) => ({
        fromAge,
        dependents,
        monthlyCents: String(monthly),
      })),
      individualAmounts: item.individualAmounts.length,
    })),
    validation: {
      state: checked ? 'KNOWN' : 'UNKNOWN',
      publishable: checked?.publishable ?? false,
      minimumClassSize: checked?.minimumClassSize ?? null,
      rules: Object.entries(classRules).map(([id, { statement, source }]) => ({
        id,
        statement,
        source,
      })),
      violations: (checked?.violations ?? []).map(({ classId, ...violation }) => ({
        ruleId: violation.ruleId,
        statement: violation.statement,
        source: violation.source,
        detail: violation.detail,
        employeeIds: violation.employeeIds,
        className: nameOf(classId),
      })),
      problems: validation.status === 'INVALID' ? validation.problems : [],
      assumptions: presentAssumptions(checked?.assumptions ?? []),
      engineVersion,
    },
  };
}

const allBases: readonly LocationBasis[] = ['RESIDENCE', 'PRIMARY_WORKSITE'];
/** In the order in which the engine returns them for each location. */
const allProxies: readonly IncomeProxy[] = ['FORM_W2_WAGES', 'RATE_OF_PAY', 'FEDERAL_POVERTY_LINE'];

const notApplicable = {
  EMPLOYEE_NOT_FULL_TIME: 'The rule covers full-time employees only, and this employee is not one.',
  EMPLOYER_NOT_LARGE:
    'The rule covers applicable large employers only: those with 50 or more full-time employees and equivalents in the year before.',
} as const;

function presentSafeHarbor(
  result: EmployerSafeHarborAffordability | Invalid,
  proxy: IncomeProxy,
  locationBasis: LocationBasis,
): SafeHarborResult {
  const empty = {
    testType: 'EMPLOYER_SAFE_HARBOR',
    label: 'Estimate from synthetic workforce data',
    proxy,
    locationBasis,
    explanation: null,
    gaps: [] as GapView[],
    lcspMonthly: null,
    allowanceMonthly: null,
    requiredContributionMonthly: null,
    highestPassingMonthly: null,
  };
  if (result.status === 'INVALID')
    return {
      ...empty,
      state: 'UNKNOWN',
      gaps: result.problems.map(({ path }) => gapOf(path, 'RECORD_INCOMPLETE')),
      assumptions: [],
      stamp: null,
    };
  const { outcome, stamp } = result;
  const { lookBack, safeHarbor, lcsp, ...rest } = stamp;
  const common = {
    ...empty,
    assumptions: presentAssumptions(result.assumptions),
    stamp: {
      ...rest,
      // The CMS table names the plan behind each premium. No employer view may name a plan.
      lcsp:
        lcsp?.kind === 'OFFICIAL_EMPLOYER_TABLE'
          ? {
              label: lcsp.label,
              tableVersionId: lcsp.tableVersionId,
              planYear: lcsp.planYear,
              ratesAsOf: lcsp.ratesAsOf,
              publishedOn: lcsp.publishedOn,
            }
          : null,
      lookBackBasis: lookBack.basis,
      premiumMonth: lookBack.premiumMonth,
      proxySource: safeHarbor.source,
      proxyParameterId: safeHarbor.parameterId,
      wages: safeHarbor.wages,
    },
  };
  switch (outcome.state) {
    case 'KNOWN':
      return {
        ...common,
        state: outcome.safeHarborMet ? 'MET' : 'NOT_MET',
        lcspMonthly: String(outcome.lcspMonthly),
        allowanceMonthly: String(outcome.allowanceMonthly),
        requiredContributionMonthly: String(outcome.requiredContributionMonthly),
        highestPassingMonthly: String(outcome.highestPassingContributionMonthly),
      };
    case 'NOT_APPLICABLE':
      return {
        ...common,
        state: 'NOT_APPLICABLE',
        explanation: `${notApplicable[outcome.reason]} ${outcome.source}.`,
      };
    default:
      return { ...common, state: outcome.state, gaps: presentGaps(outcome.gaps) };
  }
}

type Assessed =
  | { readonly gaps: readonly GapView[]; readonly policy: PolicyVersion | null }
  | {
      readonly gaps: null;
      readonly policy: PolicyVersion;
      readonly employees: readonly {
        readonly source: EmployerAssessment;
        readonly className: string | null;
        readonly results: readonly SafeHarborResult[];
      }[];
    };

async function assess(
  context: RequestContext,
  month: string,
  locationBases: readonly LocationBasis[],
): Promise<Assessed> {
  const policy = await policyFor(context.loaders, month);
  if (!policy) return { gaps: [gapOf('policy', 'NO_PUBLISHED_POLICY')], policy };
  const employer = await employerFor(context, policy);
  const counties = new Set([
    ...employer.worksites.map(({ countyFips }) => countyFips),
    ...employer.employees.flatMap(({ homeOfRecord }) =>
      homeOfRecord.map(({ value }) => value.countyFips),
    ),
  ]);
  const result = assessEmployer({
    employer,
    policies: [{ from: policy.terms.planYearStartsOn, value: policy.policy }],
    monthStartsOn: month,
    lookBack: policy.lookBack,
    locationBases,
    tables: await context.database.plans.lcspTables([...counties]),
  });
  if (result.status === 'INVALID')
    return { gaps: result.problems.map(({ path }) => gapOf(path, 'RECORD_INCOMPLETE')), policy };
  return {
    gaps: null,
    policy,
    employees: result.employees.map((source) => ({
      source,
      className: policy.policy.classes.find(({ id }) => id === source.classId)?.name ?? null,
      results: (source.offer?.employerSafeHarbors ?? []).flatMap((item, index) => {
        const basis = locationBases[Math.floor(index / allProxies.length)];
        const proxy = allProxies[index % allProxies.length];
        return basis && proxy ? [presentSafeHarbor(item, proxy, basis)] : [];
      }),
    })),
  };
}

export async function loadSafeHarbors(
  context: RequestContext,
  input: {
    readonly month: string;
    readonly locationBases: readonly LocationBasis[];
    readonly proxies: readonly IncomeProxy[];
    readonly employeeIds?: readonly string[] | null | undefined;
  },
): Promise<Omit<WorkforceSafeHarbors, 'rows'> & { rows: SafeHarborRowSource[] }> {
  const { month, employeeIds } = input;
  for (const path of ['locationBases', 'proxies'] as const)
    if (input[path].length === 0) throw badInput([{ path, message: 'cannot be empty' }]);
  const bases = allBases.filter((basis) => input.locationBases.includes(basis));
  const assessed = await assess(context, month, bases);
  const wanted = employeeIds && new Set(employeeIds.map((id) => decodeId('employee', id)));
  return {
    state: assessed.gaps ? 'UNKNOWN' : 'KNOWN',
    gaps: assessed.gaps ?? [],
    notice: safeHarborNotice,
    month,
    rows: (assessed.gaps ? [] : assessed.employees)
      .filter(({ source }) => !wanted || wanted.has(source.employeeId))
      .map(({ source, className, results }) => ({
        employeeId: source.employeeId,
        className,
        selfOnlyMonthly: source.offer && String(source.offer.selfOnlyMonthly),
        results: results.filter(({ proxy }) => input.proxies.includes(proxy)),
      })),
    policy: assessed.policy && stampOf(assessed.policy),
  };
}

export async function loadClassSummary(
  context: RequestContext,
  month: string,
): Promise<ClassSummary> {
  const assessed = await assess(context, month, allBases);
  const summary = (classId: string | null, className: string | null): ClassCounts => {
    const members = (assessed.gaps ? [] : assessed.employees).filter(
      ({ source }) => source.classId === classId,
    );
    const results = members.flatMap((member) => member.results);
    return {
      className,
      employees: members.length,
      offered: members.filter(({ source }) => source.offer !== null).length,
      counts: allBases.flatMap((locationBasis) =>
        allProxies.map((proxy) => {
          const states = results
            .filter((item) => item.proxy === proxy && item.locationBasis === locationBasis)
            .map(({ state }) => state);
          const count = (...wanted: readonly string[]) =>
            states.filter((state) => wanted.includes(state)).length;
          return {
            proxy,
            locationBasis,
            met: count('MET'),
            notMet: count('NOT_MET'),
            notApplicable: count('NOT_APPLICABLE'),
            unknown: count('UNKNOWN', 'UNSUPPORTED'),
          };
        }),
      ),
    };
  };
  const unclassed = summary(null, null);
  return {
    state: assessed.gaps ? 'UNKNOWN' : 'KNOWN',
    gaps: assessed.gaps ?? [],
    notice: safeHarborNotice,
    month,
    classes: assessed.gaps
      ? []
      : [
          ...assessed.policy.policy.classes.map(({ id, name }) => summary(id, name)),
          ...(unclassed.employees > 0 ? [unclassed] : []),
        ],
    policy: assessed.policy && stampOf(assessed.policy),
  };
}
