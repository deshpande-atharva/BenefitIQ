import {
  contradictions,
  conventionVersion,
  examples,
  type Classification,
  type ContradictionId,
  type ExampleResult,
} from './coverage-examples.ts';
import { table } from './markdown.ts';

const classifications: readonly Classification[] = [
  'MATCH_WITHIN_TOLERANCE',
  'MISMATCH_EXPLAINED',
  'MISMATCH_UNEXPLAINED',
  'NOT_COMPARED',
];

const limitedVariant = {
  LIMITED_COST_SHARING_FILED_AS_ZERO:
    "The filed amounts are those of the plan's zero cost-sharing variant. A limited cost-sharing variant charges nothing only at an Indian health care provider or with its referral, and the calculation uses the terms for other providers.",
};

const causes: Record<string, string> = {
  ...limitedVariant,
  ...Object.fromEntries(
    examples.flatMap(({ conventions }) =>
      conventions.map((item) => [item.id, `${item.statement}.`]),
    ),
  ),
};

/** How each issuer's unexplained results differ, checked against every one of them. */
const findings: readonly [scenarioId: string, issuerId: string, finding: string][] = [
  [
    'cms-having-a-baby',
    '37833',
    'Filed copays are $300 to $400 lower in 10 results, as if prenatal tests were free, and $30 to $80 higher in 12. In 4 of the 10, coinsurance is higher by the same amount.',
  ],
  [
    'cms-having-a-baby',
    '58326',
    'Deductible and copay agree. Filed coinsurance is $200 higher in 3 results and $200 to $1,300 lower in 3.',
  ],
  [
    'cms-having-a-baby',
    '79475',
    'Deductible and copay agree. Filed coinsurance is $700 higher. The only service with coinsurance is the obstetric fee.',
  ],
  [
    'cms-having-a-baby',
    '81413',
    'Deductible agrees. Filed copays are $400 to $590 lower, about the laboratory and ultrasound copays, and coinsurance is $100 to $400 higher.',
  ],
  [
    'cms-having-a-baby',
    '94529',
    'The filed total is lower in every result, by $150 to $580, mostly in coinsurance. Filed amounts are often not rounded to the nearest hundred.',
  ],
  [
    'cms-managing-diabetes',
    '37833',
    'Filed copays are $100 to $800 higher and coinsurance $80 to $400 lower in every result. The filed deductible is $300 lower in 18 and $3,100 higher in 6, about the price of the insulin.',
  ],
  [
    'cms-managing-diabetes',
    '38345',
    'Filed copays are $100 to $500 higher in every result, and in 14 no benefit of the plan has a copay. Filed deductibles differ in both directions.',
  ],
  [
    'cms-managing-diabetes',
    '58326',
    'In 3 results the deductible applies to every service in the example, and the filed amount is $150 to $450 below it. The other 2 differ in copay.',
  ],
  [
    'cms-managing-diabetes',
    '81413',
    'Filed copays are $300 lower on plans that charge a copay for every service.',
  ],
  [
    'cms-managing-diabetes',
    '94529',
    'Filed coinsurance is $60 to $450 higher in every result, and copays are higher in 31. In 9 results no benefit of the plan has coinsurance.',
  ],
  [
    'cms-simple-fracture',
    '38345',
    'Filed copays are $100 to $200 lower in every result, and the deductible is $100 to $400 higher in 16.',
  ],
  [
    'cms-simple-fracture',
    '58326',
    'In 5 results the filed deductible is $100 to $400 lower. In the other, coinsurance is $320 lower.',
  ],
  [
    'cms-simple-fracture',
    '81413',
    'The filed total is $390 to $800 lower in every result. In 26 the filed deductible leaves out emergency care, although the plan files it as due after the deductible.',
  ],
  [
    'cms-simple-fracture',
    '94529',
    'The filed total is $110 to $650 lower in 30 results, and in 17 of them the filed deductible leaves out emergency care that the plan files as due after the deductible. In the other 3, copays are $830 higher.',
  ],
];

export function renderExampleReport(
  results: readonly ExampleResult[],
  datasetVersionId: string,
): string {
  const count = (keep: (result: ExampleResult) => boolean) => results.filter(keep).length;
  const scenarioIds = examples.map((item) => item.scenarioId);
  const reasons = new Map<string, number>();
  for (const result of results) {
    if (result.classification !== 'MISMATCH_EXPLAINED') continue;
    for (const reason of result.reasons) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  const reproduced = new Map<string, number>();
  for (const id of results.flatMap((item) => item.reproducedAloneBy))
    reproduced.set(id, (reproduced.get(id) ?? 0) + 1);
  const conflicting = (id: ContradictionId, scenarioId: string, issuerId: string) =>
    count(
      (item) =>
        item.contradictions.includes(id) &&
        item.scenarioId === scenarioId &&
        item.issuerId === issuerId,
    );
  const gaps = new Map<string, number>();
  for (const result of results) {
    if (result.classification !== 'NOT_COMPARED') continue;
    for (const reason of result.reasons) gaps.set(reason, (gaps.get(reason) ?? 0) + 1);
  }
  const issuers = [...new Set(results.map((item) => item.issuerId))].sort();
  const unexplained = (scenarioId: string, issuerId: string) =>
    count(
      (item) =>
        item.scenarioId === scenarioId &&
        item.issuerId === issuerId &&
        item.classification === 'MISMATCH_UNEXPLAINED',
    );
  const open = scenarioIds.flatMap((scenarioId) =>
    issuers.flatMap((issuerId) => {
      const total = unexplained(scenarioId, issuerId);
      if (total === 0) return [];
      const finding = findings.find(([s, i]) => s === scenarioId && i === issuerId)?.[2];
      if (!finding) throw new Error(`No finding is written for ${scenarioId} ${issuerId}`);
      return [[scenarioId, issuerId, total, finding]];
    }),
  );
  return `# Calculated and filed coverage examples, plan year 2027

Issuers file the three coverage examples from their Summary of Benefits and Coverage in the Plan Attributes file. This report sets them beside the rules engine's results for dataset version ${datasetVersionId}. Run \`pnpm data:compare-examples ${datasetVersionId}\` to rebuild it.

**This is an exploratory check, not a measure of accuracy.** Neither side is a reference: issuers may use other allowed amounts and other readings of the examples, and some filings contradict the plan's own filed terms. The counts must not be quoted as an accuracy percentage.

## Method

- Each plan variant is evaluated for one person with the CMS allowed amounts, in order of service date.
- The deductible, copay and coinsurance are compared. Calculated amounts are rounded as the CMS instructions say: $100 or more to the nearest hundred, and less to the nearest ten.
- A result matches when every component is within one rounding step, which is $10 when both amounts are under $100 and $100 otherwise. Issuers may round before or after they apply a plan's limits.
- A mismatch is explained only when recalculating that same result under a named convention below reproduces every filed component within the tolerance. Conventions are alternative service mappings, version ${conventionVersion}. Only this comparison uses them.
- One set of conventions has to serve all of an issuer's plans for an example: the set that reproduces most of them. A result names only the conventions it needs. Results that the issuer's set does not reproduce stay unexplained, even if another set would reproduce them.
- The list of conventions was written after looking at which changes brought many results into line, so it favors agreement. "Explained" means consistent with the convention. The issuer has not confirmed it.
- Plans whose cost sharing the engine cannot calculate are not compared.

## Results

${table(
  ['Example', ...classifications],
  [
    ...scenarioIds.map((id) => [
      id,
      ...classifications.map((name) =>
        count((item) => item.scenarioId === id && item.classification === name),
      ),
    ]),
    ['All', ...classifications.map((name) => count((item) => item.classification === name))],
  ],
)}

By issuer, across the three examples:

${table(
  ['Issuer', ...classifications],
  issuers.map((id) => [
    id,
    ...classifications.map((name) =>
      count((item) => item.issuerId === id && item.classification === name),
    ),
  ]),
)}

## Explained mismatches

"Named as cause" counts the explained results that need the convention, and a result can need more than one. "Reproduced alone" counts every mismatch that the convention reproduces when it is the only change, whichever set the issuer was given.

${table(
  ['Convention', 'Named as cause', 'Reproduced alone', 'Meaning'],
  Object.entries(causes)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([id, meaning]) => [
      id,
      reasons.get(id) ?? 0,
      id in limitedVariant ? (reasons.get(id) ?? 0) : (reproduced.get(id) ?? 0),
      meaning,
    ]),
)}

The CMS instructions apply one copay to all inpatient services of the childbirth example and say nothing about emergency visits. The engine therefore charges each emergency and ambulance service its own copay. Issuers whose results need \`ONE_COPAY_PER_VISIT\` charge one copay instead.

## Unexplained mismatches

The differences below were checked against every result in the group, and at least one plan in most groups was read line by line beside its filed benefits. In those plans every calculated line followed the filed terms, and no engine error was found. The cause of the difference is still unknown, and the other plans in a group were not read line by line.

${table(['Example', 'Issuer', 'Results', 'How the filed amounts differ from the calculated ones'], open)}

## Filed examples that contradict the plan's filed terms

These are findings about the filed data, not about the engine. In ${String(count((item) => item.contradictions.length > 0))} results the coverage example conflicts with the cost sharing the issuer filed for the same plan. Limits are exceeded only when the excess is larger than rounding can cause.

${table(
  ['Finding', 'Example', 'Issuer', 'Results', 'Meaning'],
  (Object.keys(contradictions) as ContradictionId[]).flatMap((id) => {
    const found = scenarioIds.flatMap((scenarioId) =>
      issuers.flatMap((issuerId) => {
        const total = conflicting(id, scenarioId, issuerId);
        return total > 0 ? [[id, scenarioId, issuerId, total, contradictions[id]]] : [];
      }),
    );
    return found.length > 0 ? found : [[id, 'none', '', 0, contradictions[id]]];
  }),
)}

## Not compared

${table(
  ['Reason', 'Results'],
  [...gaps].sort(([a], [b]) => (a < b ? -1 : 1)).map(([reason, total]) => [reason, total]),
)}
`;
}
