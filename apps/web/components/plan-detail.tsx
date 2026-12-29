import type { PlanDetailQuery } from '../graphql/generated/graphql';
import { dayName, dollars, words } from '../lib/format';
import { Amount, Assumptions, Gaps, policyRow, Stamp, StateBadge } from './results';
import { basisTexts } from './texts';
import { WorstCaseSection } from './worst-case';

type Detail = NonNullable<PlanDetailQuery['myPlanDetail']>;
type Evaluation = NonNullable<Detail['evaluation']>;
type Line = Evaluation['lines'][number];

const coverage: Record<Line['coverage'], string> = {
  COVERED: 'Covered',
  NOT_COVERED: 'Not covered',
  QUANTITY_LIMIT_EXCEEDED: 'Over the plan’s quantity limit',
  UNKNOWN: 'Coverage unknown',
};

const amountColumns = [
  ['deductible', 'Deductible'],
  ['copay', 'Copay'],
  ['coinsurance', 'Coinsurance'],
  ['planPayment', 'Plan pays'],
  ['qualifying', 'Counts toward the maximum'],
  ['nonQualifying', 'Does not count'],
  ['nonCovered', 'Not covered'],
] as const satisfies readonly (readonly [keyof Line, string])[];

function Accumulators({ line }: { line: Line }) {
  if (line.accumulators.length === 0) return <>None apply</>;
  return (
    <ul>
      {line.accumulators.map((item) => {
        const reached =
          item.atLeastCents === item.atMostCents
            ? dollars(item.atLeastCents)
            : `between ${dollars(item.atLeastCents)} and ${dollars(item.atMostCents)}`;
        const scope = item.scope === 'COMBINED' ? '' : `${item.scope.toLowerCase()} `;
        return (
          <li key={`${item.limitType} ${item.scope} ${item.owner}`}>
            {item.owner === 'FAMILY' ? 'Family' : 'Your'} {scope}
            {item.limitType === 'MOOP' ? 'out-of-pocket maximum' : 'deductible'}: {reached} of{' '}
            {dollars(item.limitCents)}
          </li>
        );
      })}
    </ul>
  );
}

function Lines({ evaluation }: { evaluation: Evaluation }) {
  if (evaluation.lines.length === 0) return <p>This scenario has no care in the year.</p>;
  return (
    <div className="scroll" role="region" aria-labelledby="lines-caption" tabIndex={0}>
      <table>
        <caption id="lines-caption">
          Each service in the order of the year. The price of a service is an assumption and not the
          price of any provider.
        </caption>
        <thead>
          <tr>
            <th scope="col">Service</th>
            <th scope="col">Coverage</th>
            <th scope="col">Assumed price</th>
            {amountColumns.map(([key, label]) => (
              <th key={key} scope="col">
                {label}
              </th>
            ))}
            <th scope="col">Used so far, after the service</th>
          </tr>
        </thead>
        <tbody>
          {evaluation.lines.map((line) => (
            <tr key={line.id}>
              <th scope="row">
                {line.service}
                <span className="muted">
                  {' '}
                  {line.units} {line.unit}
                  {line.units === 1 ? '' : 's'}
                  {line.benefit ? `. Terms of: ${line.benefit}` : ''}
                  {line.hasUnreadExplanation
                    ? '. The plan filed a note on this benefit that BenefitIQ does not read.'
                    : ''}
                </span>
              </th>
              <td>{coverage[line.coverage]}</td>
              <td className="amount" title={line.allowedAmountSource}>
                {dollars(line.allowedCents)}
              </td>
              {amountColumns.map(([key]) => (
                <td key={key} className="amount">
                  <Amount amount={line[key]} explain={key === 'deductible'} />
                </td>
              ))}
              <td className="wide">
                <Accumulators line={line} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const totals = [
  ['deductible', 'You pay in deductibles'],
  ['copay', 'You pay in copays'],
  ['coinsurance', 'You pay in coinsurance'],
  ['planPayment', 'The plan pays'],
  ['qualifyingCostSharing', 'Counts toward the out-of-pocket maximum'],
  ['nonQualifyingCostSharing', 'Cost sharing that does not count toward it'],
  ['nonCoveredSpending', 'Services that are not covered'],
] as const satisfies readonly (readonly [keyof Evaluation, string])[];

export function PlanDetail({ detail }: { detail: Detail }) {
  const { plan, scenario, evaluation, excluded } = detail;
  return (
    <>
      <h2>{plan.name}</h2>
      <Stamp
        rows={[
          ['Plan', plan.variantId],
          ['Issuer', plan.issuerId],
          ['Metal level', plan.metalLevel],
          ['Variation', plan.variation],
        ]}
      />
      {excluded ? (
        <div className="notice">
          <p>This plan is left out of your comparison. {excluded.statement}</p>
          <p className="muted">{excluded.source}</p>
        </div>
      ) : null}
      {evaluation ? (
        <>
          <section aria-labelledby="total-heading">
            <h3 id="total-heading">Your year with this care: {scenario.title}</h3>
            <p className="muted">
              {scenario.label}. {scenario.source}
            </p>
            <p className="outcome">
              Total cost: <Amount amount={evaluation.totalHouseholdExpenditure} />
            </p>
            <Premium evaluation={evaluation} basis={detail.premiumBasis} />
            <dl>
              {totals.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    <Amount amount={evaluation[key]} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-labelledby="services-heading">
            <h3 id="services-heading">Service by service</h3>
            <Lines evaluation={evaluation} />
          </section>
          {evaluation.worstCase ? <WorstCaseSection worstCase={evaluation.worstCase} /> : null}
          <section aria-labelledby="assumptions-heading">
            <h3 id="assumptions-heading">What this relies on</h3>
            <Assumptions items={evaluation.assumptions} />
            <Provenance stamp={evaluation.stamp} detail={detail} />
          </section>
        </>
      ) : null}
      {!evaluation && !excluded ? (
        <div className="notice">
          <StateBadge state={detail.state} />
          <Gaps gaps={detail.gaps} />
        </div>
      ) : null}
    </>
  );
}

function Premium({
  evaluation: { premium },
  basis,
}: {
  evaluation: Evaluation;
  basis: Detail['premiumBasis'];
}) {
  return (
    <>
      {basis ? <p>{basisTexts[basis]}</p> : null}
      <dl>
        <dt>Premium before the allowance</dt>
        <dd>
          <Amount amount={premium.grossMonthly} /> a month
        </dd>
        <dt>Allowance used</dt>
        <dd>
          <Amount amount={premium.allowanceUsedMonthly} /> a month
        </dd>
        <dt>Premium you pay</dt>
        <dd>
          <Amount amount={premium.netMonthly} /> a month,{' '}
          <Amount amount={premium.netAnnual} explain={false} /> for the{' '}
          {premium.months === null ? 'year' : `${String(premium.months)} months of coverage`}
        </dd>
      </dl>
    </>
  );
}

export const stampRows = (stamp: {
  readonly engineVersion: string;
  readonly datasetVersionId: string;
  readonly planYear: number;
  readonly parameterVersion: string;
  readonly mappingVersion: string;
  readonly scenarioId: string;
  readonly scenarioVersion: number;
  readonly allowedAmountMultiplier: string;
}) =>
  [
    [
      'Plan data',
      `CMS Exchange files for ${String(stamp.planYear)}, dataset ${stamp.datasetVersionId}`,
    ],
    ['Scenario', `${stamp.scenarioId}, version ${String(stamp.scenarioVersion)}`],
    ['Price multiplier', stamp.allowedAmountMultiplier],
    ['Engine', `${stamp.engineVersion}, parameters ${stamp.parameterVersion}`],
    ['Service mapping', stamp.mappingVersion],
  ] as const;

const Provenance = ({ stamp, detail }: { stamp: Evaluation['stamp']; detail: Detail }) => (
  <Stamp rows={[...stampRows(stamp), policyRow(detail.policy), ['Result', detail.resultHash]]} />
);

export function NetCost({ cost }: { cost: PlanDetailQuery['myNetCost'] }) {
  const { stamp } = cost;
  return (
    <section aria-labelledby="net-cost-heading">
      <h2 id="net-cost-heading">
        Premium for this plan if you {cost.decision === 'ACCEPTED' ? 'accept' : 'opt out of'} the
        ICHRA
      </h2>
      <p>{cost.label}</p>
      <dl>
        <dt>Premium</dt>
        <dd>
          <Amount amount={cost.grossMonthly} /> a month
        </dd>
        <dt>Allowance used</dt>
        <dd>
          <Amount amount={cost.allowanceUsedMonthly} /> a month
        </dd>
        <dt>You pay</dt>
        <dd>
          <Amount amount={cost.netMonthly} /> a month
        </dd>
        <dt>For the year</dt>
        <dd>
          <Amount amount={cost.netAnnual} />
        </dd>
      </dl>
      <details>
        <summary>How this was calculated</summary>
        <Assumptions items={cost.assumptions} />
        {stamp ? (
          <Stamp
            rows={[
              ['Test', words(cost.testType)],
              ['Period', `${dayName(stamp.effectiveFrom)} to ${dayName(stamp.effectiveTo)}`],
              [
                'Plan data',
                stamp.datasetVersionId
                  ? `${stamp.dataLabel}, dataset ${stamp.datasetVersionId}`
                  : null,
              ],
              ['Place', stamp.countyFips ? `County ${stamp.countyFips}` : null],
              ['Age on', dayName(stamp.ageOn)],
              ['Lowest-cost silver plan', words(stamp.lcsp)],
              ['Income percentage', words(stamp.percentage)],
              ['Safe harbor', words(stamp.safeHarbor)],
              ['Engine', `${stamp.engineVersion}, parameters ${stamp.parameterVersion}`],
              policyRow(stamp.policy),
            ]}
          />
        ) : null}
      </details>
    </section>
  );
}
