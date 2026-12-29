import type { PublishedPolicyQuery } from '../graphql/generated/graphql';
import { dayName, dollars } from '../lib/format';
import { Assumptions, policyRow, Stamp } from './results';

type Policy = NonNullable<PublishedPolicyQuery['publishedPolicy']>;
type PolicyClass = Policy['classes'][number];

const definitionNames = {
  SECTION_105H: 'section 105(h) of the tax code',
  SECTION_4980H: 'section 4980H of the tax code',
};
const lookBackNames = {
  LOOK_BACK_MONTH:
    'January of the year before the plan year, or January of the plan year if it starts later in the year',
  CURRENT_MONTH: 'The month that is tested',
};

export function PolicyTerms({ policy }: { policy: Policy }) {
  return (
    <>
      <Stamp
        rows={[
          policyRow(policy.stamp),
          ['Employees expected on the first day', policy.employeesExpected],
          [
            'Full-time employees and equivalents in the year before',
            policy.precedingYearFullTimeEquivalents,
          ],
          ['Full-time and part-time follow', definitionNames[policy.definitions.fullTime]],
          ['Seasonal follows', definitionNames[policy.definitions.seasonal]],
          ['Premium month for the safe harbors', lookBackNames[policy.lookBack]],
          ['Poverty guideline', policy.povertyGuidelineYear],
        ]}
      />
      <Validation validation={policy.validation} />
      <section aria-labelledby="classes-heading">
        <h2 id="classes-heading">Classes of employees</h2>
        {policy.classes.map((item) => (
          <ClassTerms key={item.id} item={item} />
        ))}
      </section>
    </>
  );
}

function Validation({ validation }: { validation: Policy['validation'] }) {
  const { violations, problems } = validation;
  return (
    <section aria-labelledby="validation-heading">
      <h2 id="validation-heading">Check against the class rules</h2>
      {problems.length > 0 ? (
        <div className="problem">
          <p>The terms could not be checked, so it is unknown whether they follow the rules.</p>
          <ul>
            {problems.map(({ path, message }) => (
              <li key={`${path} ${message}`}>
                {path} {message}
              </li>
            ))}
          </ul>
        </div>
      ) : violations.length === 0 ? (
        <p className="outcome">Passed. No rule that BenefitIQ checks is broken.</p>
      ) : (
        <ul className="problem">
          {violations.map((violation) => (
            <li key={`${violation.ruleId} ${violation.className ?? ''}`}>
              <strong>{violation.className ?? 'All classes'}</strong>: {violation.statement}{' '}
              {violation.detail}. {violation.source}.{' '}
              {violation.employees.length > 0
                ? `Affects ${violation.employees.map(({ name }) => name).join(', ')}.`
                : null}
            </li>
          ))}
        </ul>
      )}
      <p>
        It is a check of these rules only, made against the employees on the first day of the plan
        year. It is not legal advice.
        {validation.minimumClassSize === null
          ? null
          : ` The minimum class size, where one applies, is ${String(validation.minimumClassSize)}.`}
      </p>
      <details>
        <summary>The {validation.rules.length} rules that were checked</summary>
        <ul>
          {validation.rules.map(({ id, statement, source }) => (
            <li key={id}>
              {statement} <span className="muted">{source}</span>
            </li>
          ))}
        </ul>
        <Assumptions items={validation.assumptions} />
        <Stamp rows={[['Engine', validation.engineVersion]]} />
      </details>
    </section>
  );
}

const allowanceText = (cents: string | undefined) =>
  cents === undefined ? 'As for fewer dependents' : dollars(cents);

function ClassTerms({ item }: { item: PolicyClass }) {
  const tiers = [...new Set(item.allowances.map(({ dependents }) => dependents))].sort(
    (a, b) => a - b,
  );
  const ages = [...new Set(item.allowances.map(({ fromAge }) => fromAge))].sort((a, b) => a - b);
  const at = (age: number, tier: number) =>
    item.allowances.find(({ fromAge, dependents }) => fromAge === age && dependents === tier);
  const caption = `${item.id}-caption`;
  return (
    <section aria-labelledby={`${item.id}-heading`} className="class-terms">
      <h3 id={`${item.id}-heading`}>{item.name}</h3>
      <p>Everyone who meets all of these:</p>
      <ul>
        {item.criteria.map(({ kind, description, source }) => (
          <li key={kind}>
            {description} <span className="muted">{source}</span>
          </li>
        ))}
      </ul>
      <p>
        {item.ichraOffered
          ? item.ichraForHiresFrom
            ? `Employees hired from ${dayName(item.ichraForHiresFrom)} are offered the ICHRA. Others keep the group plan.`
            : 'The class is offered the ICHRA.'
          : item.groupPlanOffered
            ? 'The class is offered a traditional group plan and no ICHRA.'
            : 'The class is offered neither the ICHRA nor a group plan.'}
        {item.individualAmounts > 0
          ? ` ${String(item.individualAmounts)} employees were promised an amount outside the schedule.`
          : null}
      </p>
      {item.allowances.length > 0 ? (
        <div className="scroll" role="region" aria-labelledby={caption} tabIndex={0}>
          <table>
            <caption id={caption}>
              Monthly allowance for {item.name}, by age and number of dependents
            </caption>
            <thead>
              <tr>
                <th scope="col">Age from</th>
                {tiers.map((tier, index) => (
                  <th key={tier} scope="col">
                    {tier === 0
                      ? 'Employee alone'
                      : `${String(tier)}${index === tiers.length - 1 ? ' or more' : ''} ${tier === 1 && index < tiers.length - 1 ? 'dependent' : 'dependents'}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ages.map((age) => (
                <tr key={age}>
                  <th scope="row">{age}</th>
                  {tiers.map((tier) => (
                    <td key={tier} className="amount">
                      {allowanceText(at(age, tier)?.monthlyCents)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
