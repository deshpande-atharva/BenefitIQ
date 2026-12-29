import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PolicyTerms } from '../../../components/policy';
import { Loading, Shell, Unavailable } from '../../../components/shell';
import { PublishedPolicyDocument } from '../../../graphql/generated/graphql';
import { planYear } from '../../../lib/months';
import { answerFor, openPage, type Ask } from '../../../server/page';

export const metadata: Metadata = { title: 'ICHRA terms | BenefitIQ' };

const what = 'The ICHRA terms';
const path = '/employer/policy';

export default async function PolicyPage() {
  const opened = await openPage(path, 'EMPLOYER');
  return (
    <Shell title={`ICHRA terms for ${String(planYear)}`} what={what} opened={opened} wide>
      {(ask) => (
        <Suspense fallback={<Loading what="the terms" />}>
          <Policy ask={ask} />
        </Suspense>
      )}
    </Shell>
  );
}

async function Policy({ ask }: { ask: Ask }) {
  const answer = await answerFor(path, () => ask(PublishedPolicyDocument, { planYear }));
  if (!answer) return <Unavailable what={what} />;
  return answer.publishedPolicy ? (
    <PolicyTerms policy={answer.publishedPolicy} />
  ) : (
    <p className="notice">No ICHRA terms are published for this plan year.</p>
  );
}
