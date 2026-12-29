import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SafeHarborTable } from '../../../components/employer';
import { MonthForm } from '../../../components/month-form';
import { Loading, Shell, Unavailable } from '../../../components/shell';
import { SafeHarborsDocument } from '../../../graphql/generated/graphql';
import { locations, proxies } from '../../../lib/employer';
import { readMonth, type Params } from '../../../lib/months';
import { answerFor, openPage, type Ask } from '../../../server/page';

export const metadata: Metadata = { title: 'Safe harbors | BenefitIQ' };

const what = 'The safe-harbor results';

export default async function SafeHarborsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const month = readMonth(await searchParams);
  const path = `/employer/safe-harbors?month=${month}`;
  const opened = await openPage(path, 'EMPLOYER');
  return (
    <Shell title="Safe harbors" what={what} opened={opened} wide>
      {(ask) => (
        <>
          <p>
            These tests use your payroll records and the CMS premium table for employers. They are
            about your obligations as an employer and not about what an employee can afford.
          </p>
          <MonthForm month={month} />
          <Suspense key={month} fallback={<Loading what="the results" />}>
            <Results ask={ask} month={month} path={path} />
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function Results({ ask, month, path }: { ask: Ask; month: string; path: string }) {
  const answer = await answerFor(path, () =>
    ask(SafeHarborsDocument, {
      month,
      locationBases: locations.map(([basis]) => basis),
      proxies: proxies.map(([proxy]) => proxy),
    }),
  );
  return answer ? (
    <SafeHarborTable result={answer.workforceSafeHarbors} />
  ) : (
    <Unavailable what={what} />
  );
}
