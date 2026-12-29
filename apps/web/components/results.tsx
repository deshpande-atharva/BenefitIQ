import type { AmountView, GapView, State } from '@benefitiq/rules/present';
import type { PolicyStampFieldsFragment } from '../graphql/generated/graphql';
import { dayName, dollars, percent } from '../lib/format';

const stateNames: Record<State, string> = {
  KNOWN: 'Known',
  PARTIAL: 'Partial',
  UNKNOWN: 'Unknown',
  UNSUPPORTED: 'Not calculated',
};

export const StateBadge = ({ state }: { state: State }) => (
  <span className={`state state-${state.toLowerCase()}`}>{stateNames[state]}</span>
);

export function Gaps({ gaps }: { gaps: readonly GapView[] }) {
  const texts = [...new Set(gaps.map(({ explanation }) => explanation))];
  return (
    <ul className="gaps">
      {texts.map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}

/** An amount, or the state that explains why there is none. It never falls back to zero. */
export function Amount({ amount, explain = true }: { amount: AmountView; explain?: boolean }) {
  if (amount.state === 'KNOWN' && amount.cents !== null) return <>{dollars(amount.cents)}</>;
  return (
    <>
      {amount.atLeastCents !== null ? `At least ${dollars(amount.atLeastCents)} ` : null}
      <StateBadge state={amount.state} />
      {explain ? <Gaps gaps={amount.gaps} /> : null}
    </>
  );
}

interface AssumptionView {
  readonly id: string;
  readonly statement: string;
  readonly basis: string;
}

export function Assumptions({ items }: { items: readonly AssumptionView[] }) {
  if (items.length === 0) return <p>This result relies on no assumption.</p>;
  return (
    <ul className="assumptions">
      {items.map(({ id, statement, basis }) => (
        <li key={id}>
          {statement} <span className="muted">Why: {basis}</span> <code>{id}</code>
        </li>
      ))}
    </ul>
  );
}

/** What a result was calculated from. Rows without a value are left out. */
export function Stamp({
  rows,
}: {
  rows: readonly (readonly [string, string | number | null | undefined])[];
}) {
  return (
    <dl className="stamp">
      {rows.map(([name, value]) =>
        value === null || value === undefined ? null : (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ),
      )}
    </dl>
  );
}

export const policyRow = (policy: PolicyStampFieldsFragment | null | undefined) =>
  [
    'ICHRA terms',
    policy
      ? `Version ${String(policy.version)} for the plan year from ${dayName(policy.planYearStartsOn)}, published ${dayName(policy.publishedAt)}`
      : null,
  ] as const;

export const percentageRow = (
  percentage: { readonly value: string; readonly source: string } | null | undefined,
) =>
  [
    'Required contribution percentage',
    percentage ? `${percent(percentage.value) ?? percentage.value} (${percentage.source})` : null,
  ] as const;
