import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  cents,
  compare,
  evaluate,
  findScenario,
  scenarioLibrary,
  type Amount,
  type Comparison,
  type Evaluation,
  type Household,
  type IchraStatus,
  type VariationKind,
  type Problem,
  type Stamp,
  type WorstCase,
} from '@benefitiq/rules';
import { resultHash } from '@benefitiq/rules/hash';
import { z } from 'zod';
import { loadRuntimeConfig } from './config.ts';
import { readPlanSnapshot } from './plan-snapshot.ts';
import { createKysely, createRuntimePool } from './pools.ts';

const householdFile = z.strictObject({
  coverageEffectiveOn: z.string(),
  /** Integer cents as text, as in every serialized amount. */
  monthlyContribution: z
    .string()
    .regex(/^\d{1,12}$/)
    .optional(),
  members: z.array(
    z.strictObject({
      id: z.string(),
      relationship: z.enum(['SELF', 'SPOUSE', 'CHILD']),
      dateOfBirth: z.string(),
      usesTobacco: z.boolean(),
    }),
  ),
});

const eligibilityOptions = z.strictObject({
  ichra: z.enum([
    'ACCEPTED',
    'AFFORDABLE',
    'UNAFFORDABLE_AND_OPTED_OUT',
    'NOT_OFFERED',
  ] satisfies IchraStatus[]),
  variation: z
    .enum([
      'SILVER_73',
      'SILVER_87',
      'SILVER_94',
      'ZERO_COST_SHARING',
      'LIMITED_COST_SHARING',
    ] satisfies VariationKind[])
    .nullable(),
});

async function readHousehold(path: string): Promise<Household> {
  const { monthlyContribution, ...rest } = householdFile.parse(
    // pnpm runs this script in the package folder. INIT_CWD is the folder that pnpm started in.
    JSON.parse(await readFile(resolve(process.env.INIT_CWD ?? '.', path), 'utf8')),
  );
  return monthlyContribution === undefined
    ? rest
    : { ...rest, monthlyContribution: cents(BigInt(monthlyContribution)) };
}

const usd = (value: bigint) =>
  `$${(value / 100n).toString().replace(/\B(?=(\d{3})+$)/g, ',')}.${(value % 100n).toString().padStart(2, '0')}`;

function show(amount: Amount): string {
  if (amount.state === 'KNOWN') return usd(amount.cents);
  const reasons = [...new Set(amount.gaps.map((gap) => gap.reason))].join(', ');
  return amount.state === 'PARTIAL'
    ? `PARTIAL, at least ${usd(amount.knownCents)} (${reasons})`
    : `${amount.state} (${reasons})`;
}

const print = (...lines: string[]) => {
  console.log(lines.join('\n'));
};

function printStamp(stamp: Stamp): void {
  print(
    `Dataset ${stamp.datasetVersionId}, plan year ${String(stamp.planYear)}, engine ${stamp.engineVersion}, ` +
      `parameters ${stamp.parameterVersion}, mapping ${stamp.mappingVersion}`,
  );
}

function printWorstCase({ bound, netPremium, outOfPocketMaximum, exclusions }: WorstCase): void {
  print(
    '',
    `Worst case: ${show(bound)}`,
    `  net premium ${show(netPremium)} + in-network out-of-pocket maximum ${show(outOfPocketMaximum)}`,
    '  This is not a cap on total spending. It excludes:',
  );
  for (const { statement, benefits } of exclusions) {
    const names =
      benefits.length > 0 ? ` (${String(benefits.length)}: ${benefits.join('; ')})` : '';
    print(`  - ${statement}${names}`);
  }
}

function printEvaluation(result: Evaluation): void {
  const { stamp, variantId, premium, care } = result;
  printStamp(stamp);
  print(
    `Plan ${variantId}, scenario ${String(stamp.scenarioId)} version ${String(stamp.scenarioVersion)}`,
    'Every amount is an estimate.',
    '',
  );
  if (premium.state === 'KNOWN') {
    print(
      `Premium: ${usd(premium.grossMonthly)} a month, ${usd(premium.contributionMonthly)} contributed, ` +
        `${usd(premium.netMonthly)} net; ${usd(premium.netAnnual)} for the coverage period`,
    );
    for (const member of premium.members)
      print(`  ${member.memberId}: ${usd(member.grossMonthly)} ${member.countedReason}`);
  } else print(`Premium: ${premium.state} (${premium.gaps.map((gap) => gap.reason).join(', ')})`);
  if (care) {
    print('');
    console.table(
      care.lines.map((line) => ({
        service: line.service,
        allowed: usd(line.allowedAmount),
        coverage: line.coverage,
        ...(line.result.state === 'KNOWN'
          ? {
              plan: usd(line.result.planPayment),
              deductible: usd(line.result.deductible),
              copay: usd(line.result.copay),
              coinsurance: usd(line.result.coinsurance),
              nonCovered: usd(line.result.nonCovered),
            }
          : { plan: `${line.result.state} ${line.result.reason}` }),
        accrued: line.accumulators
          .map(
            ({ limitType, atLeast, atMost }) =>
              `${limitType} ${usd(atLeast)}${atLeast === atMost ? '' : ` to ${usd(atMost)}`}`,
          )
          .join(', '),
      })),
    );
    print(
      `Allowed amounts:          ${usd(care.allowedAmount)}`,
      `Plan pays:                ${show(care.planPayment)}`,
      `Qualifying cost sharing:  ${show(care.qualifyingCostSharing)}`,
      `Other cost sharing:       ${show(care.nonQualifyingCostSharing)}`,
      `Non-covered spending:     ${show(care.nonCoveredSpending)}`,
    );
  }
  print(`Total household spending: ${show(result.totalHouseholdExpenditure)}`);
  if (result.worstCase) printWorstCase(result.worstCase);
  if (result.assumptions.length > 0) print('', `Assumptions: ${result.assumptions.join(', ')}`);
}

function printComparison(result: Comparison): void {
  const [first] = result.scenarios;
  if (first) printStamp(first.stamp);
  print('Every amount is an estimate. Each order holds for one scenario only.');
  const { ichra, variation } = result.eligibility;
  print(`Declared: ICHRA ${ichra}, cost-sharing variation ${variation ?? 'none'}`);
  const excluded = new Map<string, number>();
  for (const { reason } of result.excluded) excluded.set(reason, (excluded.get(reason) ?? 0) + 1);
  for (const [reason, count] of excluded) print(`  excluded: ${String(count)} ${reason}`);
  for (const { stamp, ranked, unranked } of result.scenarios) {
    print(
      '',
      `${String(stamp.scenarioId)}: ${String(ranked.length)} ranked, ${String(unranked.length)} not ranked`,
    );
    for (const plan of ranked.slice(0, 10))
      print(`  ${String(plan.rank).padStart(3)}  ${plan.variantId}  ${usd(plan.totalCents)}`);
    if (ranked.length > 10) print(`  ... ${String(ranked.length - 10)} more`);
    const reasons = new Map<string, number>();
    for (const plan of unranked) {
      const key = `${plan.state} ${[...new Set(plan.gaps.map((gap) => gap.reason))].sort().join(', ')}`;
      reasons.set(key, (reasons.get(key) ?? 0) + 1);
    }
    for (const [reason, count] of reasons) print(`  not ranked: ${String(count)} ${reason}`);
  }
  print('', `Pairs whose order depends on the scenario: ${String(result.reversals.length)}`);
  for (const { variants, firstCostsLessIn, secondCostsLessIn } of result.reversals.slice(0, 5))
    print(
      `  ${variants[0]} costs less in ${firstCostsLessIn.join(', ')}; ${variants[1]} in ${secondCostsLessIn.join(', ')}`,
    );
  print('', 'Plans whose rank changes when allowed amounts change:');
  for (const { stamp, changes } of result.sensitivity)
    print(
      `  ${String(stamp.scenarioId)} x ${stamp.allowedAmountMultiplier}: ${String(changes.length)}`,
    );
  print('', 'Worst cases (premium plus in-network maximum, never a cap on total spending):');
  for (const { variantId, worstCase } of result.worstCases.slice(0, 10))
    print(`  ${variantId}  ${show(worstCase.bound)}`);
  if (result.worstCases.length > 10) print(`  ... ${String(result.worstCases.length - 10)} more`);
  const [shown] = result.worstCases;
  if (shown) {
    print(`Exclusions for ${shown.variantId}:`);
    for (const { statement } of shown.worstCase.exclusions) print(`  - ${statement}`);
  }
}

function refuse(problems: readonly Problem[]): never {
  throw new Error(
    `The input is not valid\n${problems.map(({ path, message }) => `  ${path}: ${message}`).join('\n')}`,
  );
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      dataset: { type: 'string' },
      county: { type: 'string' },
      plan: { type: 'string' },
      scenario: { type: 'string' },
      household: { type: 'string' },
      ichra: { type: 'string', default: 'NOT_OFFERED' },
      variation: { type: 'string' },
    },
  });
  const required = (name: 'dataset' | 'county' | 'plan' | 'scenario' | 'household'): string => {
    const value = values[name];
    if (value === undefined) throw new Error(`--${name} is required`);
    return value;
  };
  const [command] = positionals;
  if (command !== 'evaluate' && command !== 'compare')
    throw new Error('Expected evaluate or compare');
  const household = await readHousehold(required('household'));
  const db = createKysely(createRuntimePool(loadRuntimeConfig(process.env)));
  try {
    const countyFips = required('county');
    const snapshot = await readPlanSnapshot(db, required('dataset'), countyFips);
    if (command === 'evaluate') {
      const id = required('scenario');
      const scenario = findScenario(id);
      if (!scenario)
        throw new Error(
          `Unknown scenario ${id}; expected ${scenarioLibrary.map((item) => item.id).join(', ')}`,
        );
      const variantId = required('plan');
      const result = evaluate({ snapshot, countyFips, variantId, household, scenario });
      if (result.status === 'INVALID') refuse(result.problems);
      printEvaluation(result);
      print('', `SHA-256: ${await resultHash(result)}`);
    } else {
      const eligibility = eligibilityOptions.parse({
        ichra: values.ichra,
        variation: values.variation ?? null,
      });
      const result = compare({ snapshot, household, eligibility, scenarios: scenarioLibrary });
      if (result.status === 'INVALID') refuse(result.problems);
      printComparison(result);
      print('', `SHA-256: ${await resultHash(result)}`);
    }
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
