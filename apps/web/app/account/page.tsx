import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Loading, Shell, Unavailable } from '../../components/shell';
import { OwnRecordDocument, type OwnRecordQuery } from '../../graphql/generated/graphql';
import { dayName, dollars } from '../../lib/format';
import { answerFor, openPage, type Ask } from '../../server/page';

export const metadata: Metadata = { title: 'Your account | BenefitIQ' };

const roleNames = {
  EMPLOYER_ADMIN: 'Plan sponsor administrator',
  EMPLOYER_APPROVER: 'Plan sponsor approver',
  EMPLOYER_VIEWER: 'Plan sponsor viewer',
  EMPLOYEE: 'Employee',
};
const relationships = { SELF: 'You', SPOUSE: 'Spouse', CHILD: 'Child' };

export default async function AccountPage() {
  const opened = await openPage('/account', 'ANYONE');
  return (
    <Shell title="Your account" what="Your account" opened={opened}>
      {(ask, viewer) => (
        <>
          <dl>
            <dt>Name</dt>
            <dd>{viewer.user.displayName}</dd>
            <dt>Employer</dt>
            <dd>{viewer.tenant?.name ?? 'You do not belong to an employer.'}</dd>
            <dt>Role</dt>
            <dd>{viewer.role ? roleNames[viewer.role] : 'None'}</dd>
          </dl>
          {viewer.role === 'EMPLOYEE' ? (
            <Suspense fallback={<Loading what="your information" />}>
              <Own ask={ask} />
            </Suspense>
          ) : null}
        </>
      )}
    </Shell>
  );
}

async function Own({ ask }: { ask: Ask }) {
  const answer = await answerFor('/account', () => ask(OwnRecordDocument, {}));
  return answer ? <OwnInformation own={answer.me} /> : <Unavailable what="Your information" />;
}

function OwnInformation({ own }: { own: OwnRecordQuery['me'] }) {
  const income = own.private.householdIncome.at(-1);
  const residence = own.private.residence.at(-1);
  const members = own.private.householdMembers.at(-1)?.members ?? [];
  return (
    <section aria-labelledby="own-heading">
      <h2 id="own-heading">My information</h2>
      <p>Only you can see this. Your employer cannot. All of it is synthetic.</p>
      <dl>
        <dt>Yearly household income</dt>
        <dd>{income ? `${dollars(income.cents)} since ${dayName(income.from)}` : 'Not known'}</dd>
        <dt>Home</dt>
        <dd>
          {residence
            ? `County ${residence.countyFips}${residence.zipCode ? `, ZIP code ${residence.zipCode}` : ''}, since ${dayName(residence.from)}`
            : 'Not known'}
        </dd>
      </dl>
      <table>
        <caption>Household members</caption>
        <thead>
          <tr>
            <th scope="col">Member</th>
            <th scope="col">Date of birth</th>
            <th scope="col">Uses tobacco</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr key={`${member.relationship} ${member.dateOfBirth}`}>
              <th scope="row">{relationships[member.relationship]}</th>
              <td>{member.dateOfBirth}</td>
              <td>{member.usesTobacco ? 'Yes' : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
