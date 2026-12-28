import { examples, type Classification, type ExampleResult } from './coverage-examples.ts';
import { table } from './markdown.ts';

const classifications: readonly Classification[] = [
  'MATCH_WITHIN_TOLERANCE',
  'MISMATCH_EXPLAINED',
  'MISMATCH_UNEXPLAINED',
  'NOT_COMPARED',
];

const causes: Record<string, string> = {
  LIMITED_COST_SHARING_FILED_AS_ZERO:
    'The issuer filed $0 for a limited cost-sharing variant. That holds only at an Indian health care provider or with its referral. The calculation uses the terms for other providers.',
  OTHER_ALLOWED_AMOUNTS:
    'On plans where the member pays for the whole example, the filed total differs from the CMS total, so the issuer used other allowed amounts.',
  ...Object.fromEntries(
    examples.flatMap(({ treatments }) => treatments.map((item) => [item.id, `${item.statement}.`])),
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
    'Filed deductibles are $300 lower and copays higher in 18 results. In 6, the filed deductible is $3,100 higher, about the price of the insulin.',
  ],
  [
    'cms-managing-diabetes',
    '38345',
    'Filed copays are higher in every result, by $100 to $500. Filed deductibles differ in both directions.',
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
    'Filed coinsurance is $120 to $420 higher in every result, and copays are usually higher.',
  ],
  [
    'cms-simple-fracture',
    '38345',
    'The filed total is higher in every result, by $20 to $320, mostly in the deductible.',
  ],
  [
    'cms-simple-fracture',
    '58326',
    'In 2 results the filed amount is $150 to $400 below a deductible that applies to every service in the example. The other 4 differ by up to $320 in one component.',
  ],
  [
    'cms-simple-fracture',
    '81413',
    'The filed total is lower in every result, by $100 to $600, usually in the deductible. In the plan that was read, the filed deductible leaves out emergency care, although its copay is filed as due after the deductible.',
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
- A mismatch is explained only by a cause listed below. The list of service treatments was written after looking at which changes brought many results into line, so it favors agreement. One set of treatments has to serve all of an issuer's plans for an example. "Explained" means consistent with the cause. The issuer has not confirmed it.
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

A result can have more than one cause.

${table(
  ['Cause', 'Results', 'Meaning'],
  [...reasons]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([reason, total]) => [reason, total, causes[reason] ?? '']),
)}

## Unexplained mismatches

The differences below were checked against every result in the group, and one plan in each group was read line by line beside its filed benefits. In those plans every calculated line followed the filed terms, and no engine error was found. The cause of the difference is still unknown, and the other plans in a group were not read line by line.

${table(['Example', 'Issuer', 'Results', 'How the filed amounts differ from the calculated ones'], open)}

## Not compared

${table(
  ['Reason', 'Results'],
  [...gaps].sort(([a], [b]) => (a < b ? -1 : 1)).map(([reason, total]) => [reason, total]),
)}
`;
}
