import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AffordabilityResult, OfferTerms } from '../../components/offer';
import { MonthForm } from '../../components/month-form';
import { Loading, Shell, Unavailable } from '../../components/shell';
import { OfferDocument } from '../../graphql/generated/graphql';
import { planYear, readMonth, type Params } from '../../lib/months';
import { answerFor, openPage, type Ask } from '../../server/page';

export const metadata: Metadata = { title: 'Your offer | BenefitIQ' };

const what = 'Your offer';

export default async function OfferPage({ searchParams }: { searchParams: Promise<Params> }) {
  const month = readMonth(await searchParams);
  const opened = await openPage(`/offer?month=${month}`, 'EMPLOYEE');
  return (
    <Shell title="Your ICHRA offer" what={what} opened={opened}>
      {(ask) => (
        <>
          <p>
            An individual coverage health reimbursement arrangement (ICHRA, now branded by CMS and
            SBA as a CHOICE Arrangement) is money from your employer toward a plan that you buy
            yourself.
          </p>
          <MonthForm month={month} />
          <Suspense key={month} fallback={<Loading what="your offer" />}>
            <Offer ask={ask} month={month} />
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function Offer({ ask, month }: { ask: Ask; month: string }) {
  const answer = await answerFor(`/offer?month=${month}`, () =>
    ask(OfferDocument, { planYear, month }),
  );
  if (!answer) return <Unavailable what={what} />;
  return (
    <>
      <OfferTerms offer={answer.myOffer} />
      <AffordabilityResult result={answer.myAffordability} month={month} />
      <p>
        <Link href={`/compare?month=${month}`}>Compare plans with this allowance</Link>
      </p>
    </>
  );
}
