import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HouseholdForm } from '../../components/household-form';
import { MonthForm } from '../../components/month-form';
import { Loading, Shell, Unavailable } from '../../components/shell';
import { OwnRecordDocument } from '../../graphql/generated/graphql';
import { draftOf } from '../../lib/household';
import { readMonth, type Params } from '../../lib/months';
import { answerFor, openPage, type Ask } from '../../server/page';

export const metadata: Metadata = { title: 'Your household | BenefitIQ' };

const what = 'Your household';

export default async function HouseholdPage({ searchParams }: { searchParams: Promise<Params> }) {
  const month = readMonth(await searchParams);
  const opened = await openPage(`/household?month=${month}`, 'EMPLOYEE');
  return (
    <Shell title="Your household" what={what} opened={opened}>
      {(ask) => (
        <>
          <p>
            Only you can see this page. Your employer cannot see your income, your family or any
            result that uses them. Every person here is synthetic, so do not enter real details.
          </p>
          <MonthForm month={month} />
          <Suspense key={month} fallback={<Loading what="your household" />}>
            <Household ask={ask} month={month} />
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function Household({ ask, month }: { ask: Ask; month: string }) {
  const answer = await answerFor(`/household?month=${month}`, () => ask(OwnRecordDocument, {}));
  return answer ? (
    <HouseholdForm draft={draftOf(answer.me.private, month)} />
  ) : (
    <Unavailable what={what} />
  );
}
