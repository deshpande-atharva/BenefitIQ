import Link from 'next/link';
import type { Viewer } from '../server/page';

const employeePages = [
  ['/offer', 'Your offer'],
  ['/compare', 'Compare plans'],
  ['/household', 'Your household'],
] as const;
const employerPages = [
  ['/employer/policy', 'ICHRA terms'],
  ['/employer/safe-harbors', 'Safe harbors'],
  ['/employer/classes', 'Class summary'],
] as const;

export function Header({ signedIn, viewer }: { signedIn: boolean; viewer?: Viewer | null }) {
  const role = viewer?.role;
  const pages = role === 'EMPLOYEE' ? employeePages : role ? employerPages : [];
  return (
    <header>
      <Link href="/" className="brand">
        BenefitIQ
      </Link>
      {pages.length > 0 ? (
        <nav aria-label="Main">
          <ul>
            {[...pages, ['/account', 'Your account'] as const].map(([href, label]) => (
              <li key={href}>
                <Link href={href} prefetch={false}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {signedIn ? (
        <form method="post" action="/auth/sign-out">
          <button type="submit">Sign out</button>
        </form>
      ) : null}
    </header>
  );
}
