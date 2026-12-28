import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  assessWorkforce,
  assumptions,
  type Amount,
  type Cents,
  type DeterminationStamp,
  type EmployeeAssessment,
  type EmployeePtcAffordability,
  type EmployerSafeHarborAffordability,
  type Gap,
  type IllustrativeNetCost,
  type Problem,
  type WorkforceAssessment,
} from '@benefitiq/rules';
import { resultHash } from '@benefitiq/rules/hash';
import { parseAffordabilityFile } from './affordability-file.ts';
import { loadRuntimeConfig } from './config.ts';
import { readLcspTables } from './lcsp-tables.ts';
import { CountyNotInDatasetError, readPlanSnapshot } from './plan-snapshot.ts';
import { createKysely, createRuntimePool } from './pools.ts';

const usd = (value: bigint) =>
  `$${(value / 100n).toString().replace(/\B(?=(\d{3})+$)/g, ',')}.${(value % 100n).toString().padStart(2, '0')}`;
const reasons = (gaps: readonly Gap[]) => [...new Set(gaps.map((gap) => gap.reason))].join(', ');
const show = (amount: Amount) =>
  amount.state === 'KNOWN' ? usd(amount.cents) : `${amount.state} (${reasons(amount.gaps)})`;
const print = (...lines: string[]) => {
  console.log(lines.join('\n'));
};
const list = (problems: readonly Problem[]) =>
  problems.map(({ path, message }) => `${path}: ${message}`).join('; ');

interface Compared {
  readonly lcspMonthly: Cents;
  readonly allowanceMonthly: Cents;
  readonly requiredContributionMonthly: Cents;
  readonly highestPassingContributionMonthly: Cents;
}
const comparison = (outcome: Compared) =>
  `${usd(outcome.lcspMonthly)} - ${usd(outcome.allowanceMonthly)} = ${usd(outcome.requiredContributionMonthly)}, ` +
  `limit ${usd(outcome.highestPassingContributionMonthly)}`;

function stampLine(
  stamp: DeterminationStamp & {
    readonly location: {
      readonly basis: string;
      readonly countyFips: string;
      readonly zipCode: string | null;
      readonly ratingArea: number | null;
    };
    readonly age: { readonly basis: string; readonly on: string; readonly age: number };
  },
): string {
  const { lcsp, percentage, location, age } = stamp;
  const source = !lcsp
    ? 'no premium'
    : lcsp.kind === 'OFFICIAL_EMPLOYER_TABLE'
      ? `${lcsp.label}, version ${lcsp.tableVersionId}, plan year ${String(lcsp.planYear)}, published ${lcsp.publishedOn}, plan ${lcsp.planId}`
      : `${lcsp.label}, dataset ${lcsp.datasetVersionId}, plan year ${String(lcsp.planYear)}, plan ${lcsp.planId}`;
  return [
    source,
    `${location.basis} ${location.countyFips} ${location.zipCode ?? ''} area ${String(location.ratingArea ?? 'unknown')}`,
    `age ${String(age.age)} on ${age.on} (${age.basis})`,
    percentage ? `${percentage.parameterId} = ${percentage.value}` : 'no percentage',
    `${stamp.effectiveFrom} to ${stamp.effectiveTo}`,
    `engine ${stamp.engineVersion}, parameters ${stamp.parameterVersion}`,
  ].join('; ');
}

function printEmployeeTest({
  outcome,
  consequence,
  premiumTaxCredit,
  stamp,
}: EmployeePtcAffordability) {
  const answer =
    outcome.state === 'KNOWN'
      ? `${outcome.affordableForEmployee ? 'AFFORDABLE' : 'UNAFFORDABLE'}  ${comparison(outcome)}`
      : `UNKNOWN (${reasons(outcome.gaps)})`;
  print(
    `  1 Employee premium tax credit test: ${answer}`,
    `      ${consequence.statement}`,
    `      Premium tax credit amount: ${show(premiumTaxCredit)}`,
    `      [${stampLine(stamp)}; ${stamp.incomeMeasure}]`,
  );
}

function printSafeHarbor({ outcome, stamp }: EmployerSafeHarborAffordability) {
  const answer =
    outcome.state === 'KNOWN'
      ? `${outcome.safeHarborMet ? 'MET' : 'NOT MET'}  ${comparison(outcome)}`
      : outcome.state === 'NOT_APPLICABLE'
        ? `NOT APPLICABLE (${outcome.reason})`
        : `${outcome.state} (${reasons(outcome.gaps)})`;
  const { proxy, parameterId, wages } = stamp.safeHarbor;
  print(
    `  2 Employer safe harbor, ${proxy}, ${stamp.location.basis}: ${answer}`,
    `      [${stampLine(stamp)}; premium month ${stamp.lookBack.premiumMonth} (${stamp.lookBack.basis})${parameterId ? `; ${parameterId}` : ''}${wages ? `; wages ${wages}` : ''}]`,
  );
}

function printNetCost(result: IllustrativeNetCost) {
  const { stamp } = result;
  print(
    `  3 Illustrative net cost of the named plan ${result.variantId}: ${show(result.netMonthly)} a month, ` +
      `${show(result.netAnnual)} for ${String(result.monthsInAnnual)} months`,
    `      premium ${show(result.grossMonthly)}, allowance used ${show(result.allowanceUsedMonthly)}. ${result.label}`,
    `      [${stamp.dataLabel}, dataset ${stamp.datasetVersionId ?? 'none'}; county ${stamp.countyFips ?? 'unknown'} area ${String(stamp.ratingArea ?? 'unknown')}; ages on ${stamp.ageOn}; ${stamp.effectiveFrom} to ${stamp.effectiveTo}; engine ${stamp.engineVersion}, parameters ${stamp.parameterVersion}]`,
  );
}

function printEmployee({ employeeId, classId, offer }: EmployeeAssessment): void {
  print('', `${employeeId}, class ${classId ?? 'none'}`);
  if (!offer) {
    print('  Not offered the ICHRA this month');
    return;
  }
  print(
    `  Allowance: ${usd(offer.selfOnlyMonthly)} self-only, ${usd(offer.householdMonthly)} with dependents`,
  );
  const { employeePtc, employerSafeHarbors, netCost } = offer;
  if (employeePtc.status === 'INVALID') print(`  1 INVALID ${list(employeePtc.problems)}`);
  else printEmployeeTest(employeePtc);
  for (const result of employerSafeHarbors)
    if (result.status === 'INVALID') print(`  2 INVALID ${list(result.problems)}`);
    else printSafeHarbor(result);
  if (!netCost) print('  3 No plan named');
  else if (netCost.status === 'INVALID') print(`  3 INVALID ${list(netCost.problems)}`);
  else printNetCost(netCost);
}

function printPolicy({ policyId, policy }: Extract<WorkforceAssessment, { status: 'ASSESSED' }>) {
  print(
    `Policy ${policyId}: ${policy.publishable ? 'no violations' : 'BLOCKED'} (minimum class size ${String(policy.minimumClassSize)} where it applies)`,
  );
  for (const item of policy.violations)
    print(
      `  ${item.severity} ${item.ruleId} in ${item.classId ?? 'the policy'}: ${item.detail}`,
      `      ${item.statement} ${item.source}`,
      `      employees: ${item.employeeIds.join(', ')}`,
    );
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      fixture: { type: 'string' },
      'plan-year': { type: 'string' },
      month: { type: 'string' },
      policy: { type: 'string' },
      dataset: { type: 'string' },
      employee: { type: 'string' },
      'look-back': { type: 'string', default: 'LOOK_BACK_MONTH' },
    },
  });
  if (
    values.fixture === undefined ||
    values.month === undefined ||
    values['plan-year'] === undefined
  )
    throw new Error('--fixture, --plan-year and --month are required');
  const lookBack = values['look-back'];
  if (lookBack !== 'LOOK_BACK_MONTH' && lookBack !== 'CURRENT_MONTH')
    throw new Error('--look-back must be LOOK_BACK_MONTH or CURRENT_MONTH');
  // pnpm runs this script in the package folder. INIT_CWD is the folder that pnpm started in.
  const path = resolve(process.env.INIT_CWD ?? '.', values.fixture);
  const { workforce, policies } = parseAffordabilityFile(await readFile(path, 'utf8'));
  if (!workforce.planYearStartsOn.startsWith(`${values['plan-year']}-`))
    throw new Error(`The fixture's plan year starts on ${workforce.planYearStartsOn}`);
  const policy = values.policy ? policies.find((item) => item.id === values.policy) : policies[0];
  if (!policy)
    throw new Error(`Unknown policy; expected ${policies.map((item) => item.id).join(', ')}`);

  const db = createKysely(createRuntimePool(loadRuntimeConfig(process.env)));
  try {
    const residences = workforce.employees.flatMap((item) =>
      item.residence.map((entry) => entry.value.countyFips),
    );
    const homes = [...new Set(residences)];
    const sites = workforce.worksites.map((site) => site.countyFips);
    const year = Number.parseInt(values.month.slice(0, 4), 10);
    const newest = await db
      .selectFrom('plan.published_dataset_version')
      .select('dataset_version_id')
      .where('plan_year', '=', year)
      .orderBy('dataset_version_id', 'desc')
      .executeTakeFirst();
    const dataset = values.dataset ?? newest?.dataset_version_id;
    const snapshots = [];
    for (const county of homes) {
      if (dataset === undefined) break;
      try {
        snapshots.push(await readPlanSnapshot(db, dataset, county));
      } catch (error) {
        // The tests then report the county's premium as unknown.
        if (!(error instanceof CountyNotInDatasetError)) throw error;
      }
    }
    const result = assessWorkforce({
      workforce,
      policies: [{ from: workforce.planYearStartsOn, value: policy }],
      monthStartsOn: `${values.month}-01`,
      lookBack,
      locationBases: ['RESIDENCE', 'PRIMARY_WORKSITE'],
      tables: await readLcspTables(db, [...new Set([...homes, ...sites])]),
      snapshots,
    });
    if (result.status === 'INVALID')
      throw new Error(`The input is not valid: ${list(result.problems)}`);
    print(
      `${workforce.employerName}, plan year from ${workforce.planYearStartsOn}, month ${values.month}`,
      'Every amount is an estimate for invented people. The three tests are separate and are never combined.',
      '',
    );
    printPolicy(result);
    const shown = result.employees.filter(
      (item) => values.employee === undefined || item.employeeId === values.employee,
    );
    for (const item of shown) printEmployee(item);
    const used = new Set(
      result.employees.flatMap(({ offer }) =>
        offer
          ? [offer.employeePtc, ...offer.employerSafeHarbors, offer.netCost].flatMap((item) =>
              item?.status === 'EVALUATED' ? item.assumptions : [],
            )
          : [],
      ),
    );
    print('', 'Assumptions:');
    for (const id of [...result.policy.assumptions, ...used].sort())
      print(`  ${id}: ${assumptions[id].statement}`);
    const [first] = result.employees.flatMap(({ offer }) => offer?.employerSafeHarbors ?? []);
    if (first?.status === 'EVALUATED') print('', first.notice);
    print('', `SHA-256: ${await resultHash(result)}`);
  } finally {
    await db.destroy();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exitCode = 1;
}
