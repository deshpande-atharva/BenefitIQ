import type { WorstCaseView } from '@benefitiq/rules/present';
import { Amount } from './results';

export const worstCaseMeaning =
  'Premiums for the year plus the in-network out-of-pocket maximum. You could still spend more, because it leaves out the costs listed with it.';

export function Exclusions({ worstCase }: { worstCase: WorstCaseView }) {
  return (
    <ul>
      {worstCase.exclusions.map(({ id, statement, benefits }) => (
        <li key={id}>
          {statement}
          {benefits.length > 0 ? ` ${benefits.join('; ')}.` : null}
        </li>
      ))}
    </ul>
  );
}

export function WorstCaseSection({ worstCase }: { worstCase: WorstCaseView }) {
  return (
    <section aria-labelledby="worst-case-heading">
      <h3 id="worst-case-heading">In-network worst case for the year</h3>
      <p>{worstCaseMeaning}</p>
      <dl>
        <dt>Net premiums</dt>
        <dd>
          <Amount amount={worstCase.netPremium} />
        </dd>
        <dt>
          In-network out-of-pocket maximum (
          {worstCase.limitBasis === 'INDIVIDUAL' ? 'one person' : 'whole family'})
        </dt>
        <dd>
          <Amount amount={worstCase.outOfPocketMaximum} />
        </dd>
        <dt>Together</dt>
        <dd>
          <Amount amount={worstCase.bound} />
        </dd>
      </dl>
      <p>It leaves out:</p>
      <Exclusions worstCase={worstCase} />
    </section>
  );
}
