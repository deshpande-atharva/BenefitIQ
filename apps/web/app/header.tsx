import Link from 'next/link';

export function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header>
      <Link href="/" className="brand">
        BenefitIQ
      </Link>
      {signedIn ? (
        <form method="post" action="/auth/sign-out">
          <button type="submit">Sign out</button>
        </form>
      ) : null}
    </header>
  );
}
