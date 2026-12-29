import { presentReversal } from '@benefitiq/rules/present';
import Link from 'next/link';
import { choicesQuery, type Choices } from '../lib/choices';
import { dollars } from '../lib/format';
import type { ServedComparison } from '../lib/verification';
import { stampRows } from './plan-detail';
import { Amount, Assumptions, Gaps, policyRow, Stamp, StateBadge } from './results';
import { basisTexts } from './texts';
import { Exclusions, worstCaseMeaning } from './worst-case';

type Plan = ServedComparison['plans'][number];
type Ranking = ServedComparison['scenarios'][number];
export interface Shown {
  readonly show: string;
  readonly first: string;
  readonly second: string;
}

export function ComparisonTables({
  comparison,
  choices,
  shown,
  onShow,
  busy,
}: {
  comparison: ServedComparison;
  choices: Choices;
  shown: Shown;
  onShow: (change: Partial<Shown>) => void;
  busy: boolean;
}) {
  const { plans, scenarios, excluded, premiumBasis } = comparison;
  if (comparison.state !== 'KNOWN')
    return (
      <div className="notice">
        <p>
          There is nothing to compare. <StateBadge state={comparison.state} />
        </p>
        <Gaps gaps={comparison.gaps} />
      </div>
    );
  const ranking = scenarios.find(({ scenario }) => scenario.id === shown.show) ?? scenarios[0];
  if (!ranking) return null;
  const planOf = new Map(plans.map((plan) => [plan.variantId, plan]));
  const link = (variantId: string) =>
    `/plans/${encodeURIComponent(variantId)}?${choicesQuery(choices, { show: ranking.scenario.id })}`;
  return (
    <div aria-busy={busy}>
      {premiumBasis ? <p>{basisTexts[premiumBasis]}</p> : null}
      <div className="choices">
        <label htmlFor="show">Show the order for</label>
        <select
          id="show"
          name="show"
          value={ranking.scenario.id}
          onChange={({ currentTarget }) => {
            onShow({ show: currentTarget.value });
          }}
        >
          {scenarios.map(({ scenario }) => (
            <option key={scenario.id} value={scenario.id}>
              {scenario.title}
            </option>
          ))}
        </select>
      </div>
      <RankingTable ranking={ranking} planOf={planOf} link={link} />
      <Unranked ranking={ranking} planOf={planOf} link={link} />
      <Reversal comparison={comparison} shown={shown} onShow={onShow} />
      <section aria-labelledby="excluded-heading">
        <h2 id="excluded-heading">Plans left out ({excluded.length})</h2>
        <p>These plans are sold in your county, but you cannot be shown them as a choice.</p>
        {excluded.length > 0 ? (
          <details>
            <summary>Show the plans and the reasons</summary>
            <div className="scroll" role="region" aria-labelledby="excluded-caption" tabIndex={0}>
              <table>
                <caption id="excluded-caption">Plans left out, by name</caption>
                <thead>
                  <tr>
                    <th scope="col">Plan</th>
                    <th scope="col">Variation</th>
                    <th scope="col">Reason</th>
                    <th scope="col">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {excluded.map((plan) => (
                    <tr key={plan.variantId}>
                      <th scope="row">
                        {plan.name} <span className="muted">{plan.variantId}</span>
                      </th>
                      <td>{plan.variation}</td>
                      <td>{plan.statement}</td>
                      <td>{plan.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ) : null}
      </section>
      <section aria-labelledby="basis-heading">
        <h2 id="basis-heading">What this relies on</h2>
        <Assumptions items={ranking.assumptions} />
        <Stamp
          rows={[
            ...stampRows(ranking.stamp),
            policyRow(comparison.policy),
            ['Result', comparison.resultHash],
          ]}
        />
      </section>
    </div>
  );
}

interface TableProps {
  readonly ranking: Ranking;
  readonly planOf: ReadonlyMap<string, Plan>;
  readonly link: (variantId: string) => string;
}

function PlanCells({ plan, link }: { plan: Plan | undefined; link: TableProps['link'] }) {
  if (!plan) return null;
  return (
    <>
      <th scope="row">
        <Link href={link(plan.variantId)} prefetch={false}>
          {plan.name}
        </Link>{' '}
        <span className="muted">{plan.variantId}</span>
      </th>
      <td>{plan.issuerId}</td>
      <td>{plan.metalLevel}</td>
    </>
  );
}

function RankingTable({ ranking, planOf, link }: TableProps) {
  const { scenario, ranked } = ranking;
  return (
    <section aria-labelledby="ranking-heading">
      <h2 id="ranking-heading">{scenario.title}</h2>
      <p className="muted">
        {scenario.label}. {scenario.source}
      </p>
      <p role="status">
        {ranked.length} plans, ordered by total cost in “{scenario.title}” only, lowest first.
      </p>
      <p>
        <strong>In-network worst case</strong>: {worstCaseMeaning}
      </p>
      {ranked.length > 0 ? (
        <div className="scroll" role="region" aria-labelledby="ranking-caption" tabIndex={0}>
          <table>
            <caption id="ranking-caption">
              Estimated total cost of the year for “{scenario.title}”, lowest first
            </caption>
            <thead>
              <tr>
                <th scope="col">Place</th>
                <th scope="col">Plan</th>
                <th scope="col">Issuer</th>
                <th scope="col">Metal level</th>
                <th scope="col" aria-sort="ascending">
                  Total cost
                </th>
                <th scope="col">In-network worst case</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map(({ variantId, rank, totalCents }) => {
                const plan = planOf.get(variantId);
                return (
                  <tr key={variantId}>
                    <td>{rank}</td>
                    <PlanCells plan={plan} link={link} />
                    <td className="amount">{dollars(totalCents)}</td>
                    <td>{plan ? <WorstCaseCell plan={plan} /> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

const WorstCaseCell = ({ plan: { name, worstCase } }: { plan: Plan }) => (
  <>
    <Amount amount={worstCase.bound} />
    <details>
      <summary>
        Leaves out {worstCase.exclusions.length} kinds of cost
        <span className="visually-hidden"> for {name}</span>
      </summary>
      <Exclusions worstCase={worstCase} />
    </details>
  </>
);

function Unranked({ ranking, planOf, link }: TableProps) {
  const { scenario, unranked } = ranking;
  if (unranked.length === 0) return null;
  return (
    <section aria-labelledby="unranked-heading">
      <h2 id="unranked-heading">Plans without a complete total ({unranked.length})</h2>
      <p>
        Part of the cost of these plans is not known, so they have no place in the order. This says
        nothing about whether they cost more or less.
      </p>
      <div className="scroll" role="region" aria-labelledby="unranked-caption" tabIndex={0}>
        <table>
          <caption id="unranked-caption">Plans that “{scenario.title}” cannot order</caption>
          <thead>
            <tr>
              <th scope="col">Plan</th>
              <th scope="col">Issuer</th>
              <th scope="col">Metal level</th>
              <th scope="col">State</th>
              <th scope="col">Why</th>
              <th scope="col">In-network worst case</th>
            </tr>
          </thead>
          <tbody>
            {unranked.map(({ variantId, state, gaps }) => {
              const plan = planOf.get(variantId);
              return (
                <tr key={variantId}>
                  <PlanCells plan={plan} link={link} />
                  <td>
                    <StateBadge state={state} />
                  </td>
                  <td>
                    <Gaps gaps={gaps} />
                  </td>
                  <td>{plan ? <WorstCaseCell plan={plan} /> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Reversal({
  comparison,
  shown,
  onShow,
}: {
  comparison: ServedComparison;
  shown: Shown;
  onShow: (change: Partial<Shown>) => void;
}) {
  const { plans, scenarios, reversalCount } = comparison;
  const first = plans.find(({ variantId }) => variantId === shown.first);
  const second = plans.find(({ variantId }) => variantId === shown.second);
  const pair = first && second && first !== second ? ([first, second] as const) : null;
  const result = pair && presentReversal(comparison, pair[0].variantId, pair[1].variantId);
  const totalIn = (ranking: Ranking, { variantId }: Plan) => {
    const total = ranking.ranked.find((item) => item.variantId === variantId)?.totalCents;
    return total === undefined ? 'No complete total' : dollars(total);
  };
  return (
    <section aria-labelledby="reversal-heading">
      <h2 id="reversal-heading">Does the order of two plans change?</h2>
      <p>
        {reversalCount} pairs of plans change places between the {scenarios.length} examples of care
        you compare. Choose two plans to see when each one costs less.
      </p>
      <div className="choices">
        {(['first', 'second'] as const).map((key) => (
          <div key={key}>
            <label htmlFor={`${key}-plan`}>{key === 'first' ? 'First plan' : 'Second plan'}</label>
            <select
              id={`${key}-plan`}
              name={key}
              value={(key === 'first' ? first : second)?.variantId ?? ''}
              onChange={({ currentTarget }) => {
                onShow({ [key]: currentTarget.value });
              }}
            >
              <option value="">Choose a plan</option>
              {plans.map(({ variantId, name }) => (
                <option key={variantId} value={variantId}>
                  {name} ({variantId})
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div aria-live="polite">
        {pair && result ? (
          <>
            <p className="outcome">
              {result.reverses
                ? 'Yes. Which plan costs less depends on the care.'
                : 'No. The order of these two plans is the same wherever both have a total.'}
            </p>
            <div className="scroll" role="region" aria-labelledby="reversal-caption" tabIndex={0}>
              <table>
                <caption id="reversal-caption">
                  Total cost of the two plans for each example
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Care</th>
                    <th scope="col">{pair[0].name}</th>
                    <th scope="col">{pair[1].name}</th>
                    <th scope="col">Costs less</th>
                  </tr>
                </thead>
                <tbody>
                  {scenarios.map((ranking) => {
                    const { id, title } = ranking.scenario;
                    return (
                      <tr key={id}>
                        <th scope="row">{title}</th>
                        <td className="amount">{totalIn(ranking, pair[0])}</td>
                        <td className="amount">{totalIn(ranking, pair[1])}</td>
                        <td>
                          {result.firstCostsLessIn.includes(id)
                            ? pair[0].name
                            : result.secondCostsLessIn.includes(id)
                              ? pair[1].name
                              : 'Neither, or not known'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
