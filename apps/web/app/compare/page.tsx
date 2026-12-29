import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Loading, Shell, Unavailable } from '../../components/shell';
import { Workspace } from '../../components/workspace';
import { ComparisonDocument } from '../../graphql/generated/graphql';
import { choicesQuery, readChoices, type Choices } from '../../lib/choices';
import { oneOf, type Params } from '../../lib/months';
import { answerFor, openPage, type Ask } from '../../server/page';

export const metadata: Metadata = { title: 'Compare plans | BenefitIQ' };

const what = 'The comparison';

export default async function ComparePage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const choices = readChoices(params);
  const view = {
    show: oneOf(params.show) ?? '',
    first: oneOf(params.first) ?? '',
    second: oneOf(params.second) ?? '',
  };
  const path = `/compare?${choicesQuery(choices, view)}`;
  const opened = await openPage(path, 'EMPLOYEE');
  return (
    <Shell title="Compare plans" what={what} opened={opened} wide>
      {(ask) => (
        <>
          <p>
            Each table orders plans by one thing only: the estimated total cost of a year with one
            example of care, which is premiums after your allowance plus your share of the care. The
            order changes with the care you need. This is not a recommendation.
          </p>
          <Suspense key={path} fallback={<Loading what="the comparison" />}>
            <Comparison ask={ask} path={path} choices={choices} view={view} />
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function Comparison({
  ask,
  path,
  choices,
  view,
}: {
  ask: Ask;
  path: string;
  choices: Choices;
  view: { show: string; first: string; second: string };
}) {
  const { month, scenarioIds, multiplier, decision, variation } = choices;
  const answer = await answerFor(path, () =>
    ask(ComparisonDocument, {
      input: { month, scenarioIds: [...scenarioIds], multiplier, decision, variation },
    }),
  );
  if (!answer) return <Unavailable what={what} />;
  return <Workspace served={answer.myComparison} asked={choices} view={view} />;
}
