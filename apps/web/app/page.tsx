import Link from 'next/link';
import { Footer } from '../components/shell';
import { Header } from './header';

export default function HomePage() {
  return (
    <>
      <Header signedIn={false} />
      <main>
        <h1>BenefitIQ</h1>
        <p>
          BenefitIQ shows what an ICHRA offer means (now branded by CMS and SBA as a CHOICE
          Arrangement). Employees see their allowance and compare plans across examples of care.
          Employers see their terms and the affordability safe harbors.
        </p>
        <p>
          <Link href="/account">Go to your account</Link>
        </p>
        <section aria-labelledby="notice-heading" className="notice">
          <h2 id="notice-heading">About this demonstration</h2>
          <ul>
            <li>It uses public plan data and synthetic households.</li>
            <li>
              It does not enroll anyone in coverage or send anything to an Exchange or insurer.
            </li>
            <li>It does not give medical, legal, tax or insurance advice.</li>
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
