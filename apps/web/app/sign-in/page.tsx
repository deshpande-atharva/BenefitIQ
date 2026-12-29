import type { Metadata } from 'next';
import { signInProblems, type SignInProblem } from '../../server/auth';
import { Header } from '../header';

export const metadata: Metadata = { title: 'Sign in | BenefitIQ' };

const messages: Record<SignInProblem, string> = {
  expired: 'Your session has ended. Sign in again to continue.',
  refused: 'The sign-in was not completed. Try again.',
  unregistered: 'This account is not registered with BenefitIQ. Sign in with another account.',
  unavailable: 'Signing in does not work right now. Try again in a few minutes.',
  'sign-out': 'You are still signed in, because signing out did not work. Try again.',
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { problem: code, return_to: returnTo } = await searchParams;
  const problem = signInProblems.find((known) => known === code);
  return (
    <>
      <Header signedIn={problem === 'sign-out'} />
      <main>
        <h1>Sign in</h1>
        {problem ? (
          <p role="alert" className="problem">
            {messages[problem]}
          </p>
        ) : (
          <p>You are signed out. Sign in to see your account.</p>
        )}
        {problem === 'sign-out' ? null : (
          <form method="post" action="/auth/sign-in">
            {/* The server checks the destination again before it uses it. */}
            <input
              type="hidden"
              name="return_to"
              value={typeof returnTo === 'string' ? returnTo : ''}
            />
            {problem === 'unregistered' ? (
              <input type="hidden" name="account" value="other" />
            ) : null}
            <button type="submit">Continue to sign in</button>
          </form>
        )}
        <p>Only the synthetic demonstration accounts can sign in. Do not enter real details.</p>
      </main>
    </>
  );
}
