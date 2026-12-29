import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ClassSummaryTable } from '../../../components/employer';
import { MonthForm } from '../../../components/month-form';
import { Loading, Shell, Unavailable } from '../../../components/shell';
import { ClassSummaryDocument } from '../../../graphql/generated/graphql';
import { readMonth, type Params } from '../../../lib/months';
import { answerFor, openPage, type Ask } from '../../../server/page';

export const metadata: Metadata = { title: 'Class summary | BenefitIQ' };

const what = 'The class summary';

export default async function ClassSummaryPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const month = readMonth(await searchParams);
  const path = `/employer/classes?month=${month}`;
  const opened = await openPage(path, 'EMPLOYER');
  return (
    <Shell title="Class summary" what={what} opened={opened} wide>
      {(ask) => (
        <>
          <p>
            How many employees of each class meet each safe harbor. The counts stand next to each
            other and are not combined.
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
  const answer = await answerFor(path, () => ask(ClassSummaryDocument, { month }));
  return answer ? <ClassSummaryTable result={answer.classSummary} /> : <Unavailable what={what} />;
}
