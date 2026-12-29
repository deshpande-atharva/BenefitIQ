import Link from 'next/link';
import { Header } from './header';

export default function HomePage() {
  return (
    <>
      <Header signedIn={false} />
      <main>
        <h1>BenefitIQ</h1>
        <p>
          BenefitIQ is being built to help people compare health plans, including plans paid for
          with an employer ICHRA allowance.
        </p>
        <p>
          <Link href="/account">Go to your account</Link>
        </p>
        <section aria-labelledby="notice-heading" className="notice">
          <h2 id="notice-heading">About this demonstration</h2>
          <ul>
            <li>It is designed around public plan data and synthetic households.</li>
            <li>
              It does not enroll anyone in coverage or send anything to an Exchange or insurer.
            </li>
            <li>It does not give medical, legal, tax or insurance advice.</li>
          </ul>
        </section>
      </main>
      <footer>
        <p>Plan comparison is not available yet.</p>
      </footer>
    </>
  );
}
