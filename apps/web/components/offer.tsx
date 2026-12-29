import type {
  AffordabilityFieldsFragment,
  OfferFieldsFragment,
} from '../graphql/generated/graphql';
import { dayName, dollars, monthName, words } from '../lib/format';
import { Amount, Assumptions, Gaps, percentageRow, policyRow, Stamp, StateBadge } from './results';

const noOffer = {
  NOT_OFFERED: 'Your employer does not offer the ICHRA to your class of employees.',
  NO_PUBLISHED_POLICY: 'Your employer has published no ICHRA terms for this plan year.',
  NO_CLASS: 'No class in your employer’s ICHRA terms fits your record.',
};

export function OfferTerms({ offer }: { offer: OfferFieldsFragment }) {
  return (
    <section aria-labelledby="offer-heading">
      <h2 id="offer-heading">What your employer offers</h2>
      {offer.state !== 'OFFERED' ? (
        <p>{noOffer[offer.state]}</p>
      ) : (
        <dl>
          <dt>Monthly allowance for you and your dependents</dt>
          <dd>{dollars(offer.householdMonthly ?? '')}</dd>
          <dt>Monthly allowance for you alone</dt>
          <dd>{dollars(offer.selfOnlyMonthly ?? '')}</dd>
          <dt>Your class</dt>
          <dd>{offer.className}</dd>
          <dt>What sets the amount</dt>
          <dd>
            Your age of {offer.age}, and {offer.dependentCount}{' '}
            {offer.dependentCount === 1 ? 'dependent' : 'dependents'} on your employer’s record
          </dd>
          <dt>Starts</dt>
          <dd>{offer.startsOn ? dayName(offer.startsOn) : null}</dd>
        </dl>
      )}
      {offer.policy ? <Stamp rows={[policyRow(offer.policy)]} /> : null}
    </section>
  );
}

export function AffordabilityResult({
  result,
  month,
}: {
  result: AffordabilityFieldsFragment;
  month: string;
}) {
  const { stamp } = result;
  return (
    <section aria-labelledby="affordability-heading">
      <h2 id="affordability-heading">Your premium tax credit test for {monthName(month)}</h2>
      <p>
        This test decides whether the offer rules out a premium tax credit. It uses your household
        income, so only you can see it. Your employer’s own tests are separate and can give another
        result.
      </p>
      {result.state === 'KNOWN' ? (
        <>
          <p className="outcome">
            {result.affordable
              ? 'The offer counts as affordable for you.'
              : 'The offer does not count as affordable for you.'}
          </p>
          {result.consequence ? (
            <p>
              {result.consequence.statement}{' '}
              <span className="muted">{result.consequence.source}</span>
            </p>
          ) : null}
          <dl>
            <dt>Lowest-cost silver premium for you alone, where you live</dt>
            <dd>{dollars(result.lcspMonthly ?? '')} a month</dd>
            <dt>Allowance for you alone</dt>
            <dd>{dollars(result.allowanceMonthly ?? '')} a month</dd>
            <dt>What you would pay for that plan</dt>
            <dd>{dollars(result.requiredContributionMonthly ?? '')} a month</dd>
            <dt>Most that would still count as affordable</dt>
            <dd>{dollars(result.highestAffordableMonthly ?? '')} a month</dd>
          </dl>
        </>
      ) : (
        <div className="notice">
          <StateBadge state={result.state} />
          <Gaps gaps={result.gaps} />
        </div>
      )}
      <dl>
        <dt>Amount of a premium tax credit</dt>
        <dd>
          <Amount amount={result.premiumTaxCredit} />
        </dd>
      </dl>
      <details>
        <summary>How this was calculated</summary>
        <p>{result.label}.</p>
        <Assumptions items={result.assumptions} />
        {stamp ? (
          <Stamp
            rows={[
              ['Test', words(result.testType)],
              ['Period', `${dayName(stamp.effectiveFrom)} to ${dayName(stamp.effectiveTo)}`],
              percentageRow(stamp.percentage),
              [
                'Silver premium',
                stamp.lcsp
                  ? `${stamp.lcsp.label}, dataset ${stamp.lcsp.datasetVersionId}, plan ${stamp.lcsp.planId}`
                  : null,
              ],
              [
                'Place',
                `${words(stamp.location.basis)}, county ${stamp.location.countyFips}${stamp.location.ratingArea === null ? '' : `, rating area ${String(stamp.location.ratingArea)}`}`,
              ],
              ['Age', `${String(stamp.age.age)} on ${dayName(stamp.age.on)}`],
              ['Income', words(stamp.incomeMeasure)],
              ['Rule', stamp.source],
              ['Engine', `${stamp.engineVersion}, parameters ${stamp.parameterVersion}`],
              policyRow(stamp.policy),
            ]}
          />
        ) : null}
      </details>
    </section>
  );
}
