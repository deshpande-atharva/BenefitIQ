import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServices } from '../../server';
import { loadAccount, type OwnRecord } from '../../server/account';
import { RefusedError, UnavailableError } from '../../server/errors';
import { Header } from '../header';

export const metadata: Metadata = { title: 'Your account | BenefitIQ' };

const roleNames = {
  EMPLOYER_ADMIN: 'Plan sponsor administrator',
  EMPLOYER_APPROVER: 'Plan sponsor approver',
  EMPLOYER_VIEWER: 'Plan sponsor viewer',
  EMPLOYEE: 'Employee',
};
const relationships = { SELF: 'You', SPOUSE: 'Spouse', CHILD: 'Child' };

/** Formats integer cents without passing through a floating-point number. */
function dollars(cents: string): string {
  const digits = cents.padStart(3, '0');
  return `$${digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',')}.${digits.slice(-2)}`;
}

async function load() {
  // Read first, which tells a build that the page depends on the request.
  const jar = await cookies();
  const { api, auth, log } = getServices();
  const session = jar.get(auth.cookieName)?.value;
  if (!session) return 'signed-out';
  try {
    const token = await auth.accessToken(session);
    return token ? await loadAccount(api, token) : 'expired';
  } catch (error) {
    if (error instanceof RefusedError) return 'expired';
    if (!(error instanceof UnavailableError)) throw error;
    log('the account page could not load', error);
    return 'unavailable';
  }
}

export default async function AccountPage() {
  const account = await load();
  if (account === 'signed-out' || account === 'expired')
    redirect(getServices().auth.signInPage(account === 'expired' ? 'expired' : null, '/account'));
  if (account === 'unavailable')
    return (
      <>
        <Header signedIn />
        <main>
          <h1>Your account</h1>
          <p role="alert" className="problem">
            Your account cannot be shown right now. Try again in a few minutes.
          </p>
        </main>
      </>
    );
  const { viewer, own } = account;
  return (
    <>
      <Header signedIn />
      <main>
        <h1>Your account</h1>
        <dl>
          <dt>Name</dt>
          <dd>{viewer.user.displayName}</dd>
          <dt>Employer</dt>
          <dd>{viewer.tenant?.name ?? 'You do not belong to an employer.'}</dd>
          <dt>Role</dt>
          <dd>{viewer.role ? roleNames[viewer.role] : 'None'}</dd>
        </dl>
        {own ? <OwnInformation own={own} /> : null}
      </main>
    </>
  );
}

function OwnInformation({ own }: { own: OwnRecord }) {
  const income = own.private.householdIncome.at(-1);
  const residence = own.private.residence.at(-1);
  const members = own.private.householdMembers.at(-1)?.members ?? [];
  return (
    <section aria-labelledby="own-heading">
      <h2 id="own-heading">My information</h2>
      <p>Only you can see this. Your employer cannot. All of it is synthetic.</p>
      <dl>
        <dt>Yearly household income</dt>
        <dd>{income ? `${dollars(income.cents)} since ${income.from}` : 'Not known'}</dd>
        <dt>Home</dt>
        <dd>
          {residence
            ? `County ${residence.countyFips}${residence.zipCode ? `, ZIP code ${residence.zipCode}` : ''}, since ${residence.from}`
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
