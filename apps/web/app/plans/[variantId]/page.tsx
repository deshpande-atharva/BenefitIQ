import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChoiceFields } from '../../../components/choice-fields';
import { NetCost, PlanDetail } from '../../../components/plan-detail';
import { Loading, Shell, Unavailable } from '../../../components/shell';
import { PlanDetailDocument } from '../../../graphql/generated/graphql';
import { choicesQuery, readChoices, scenarios, type Choices } from '../../../lib/choices';
import { oneOf, type Params } from '../../../lib/months';
import { answerFor, openPage, type Ask } from '../../../server/page';

export const metadata: Metadata = { title: 'Plan detail | BenefitIQ' };

const what = 'This plan';

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ variantId: string }>;
  searchParams: Promise<Params>;
}) {
  const variantId = decodeURIComponent((await params).variantId);
  const query = await searchParams;
  const choices = readChoices(query);
  const scenarioId =
    scenarios.find(({ id }) => id === oneOf(query.show))?.id ?? choices.scenarioIds[0] ?? '';
  const path = `/plans/${encodeURIComponent(variantId)}?${choicesQuery(choices, { show: scenarioId })}`;
  const opened = await openPage(path, 'EMPLOYEE');
  return (
    <Shell title="Plan detail" what={what} opened={opened} wide>
      {(ask) => (
        <>
          <p>
            <Link href={`/compare?${choicesQuery(choices, { show: scenarioId })}`}>
              Back to the comparison
            </Link>
          </p>
          <form method="get" className="choices">
            {choices.scenarioIds.length < scenarios.length
              ? choices.scenarioIds.map((id) => (
                  <input key={id} type="hidden" name="scenario" value={id} />
                ))
              : null}
            <label htmlFor="show">Care in the year</label>
            <select id="show" name="show" defaultValue={scenarioId}>
              {scenarios.map(({ id, title }) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
            <ChoiceFields choices={choices} />
            <button type="submit">Show</button>
          </form>
          <Suspense key={path} fallback={<Loading what="the plan" />}>
            <Detail
              ask={ask}
              path={path}
              variantId={variantId}
              choices={choices}
              scenarioId={scenarioId}
            />
          </Suspense>
        </>
      )}
    </Shell>
  );
}

async function Detail({
  ask,
  path,
  variantId,
  choices,
  scenarioId,
}: {
  ask: Ask;
  path: string;
  variantId: string;
  choices: Choices;
  scenarioId: string;
}) {
  const { month, multiplier, decision, variation } = choices;
  const answer = await answerFor(path, () =>
    ask(PlanDetailDocument, {
      variantId,
      input: { month, scenarioId, multiplier, decision, variation },
      netCost: { variantId, month, decision, variation },
    }),
  );
  if (!answer) return <Unavailable what={what} />;
  if (!answer.myPlanDetail)
    return (
      <p role="alert" className="problem">
        There is no such plan in your county, or you have no ICHRA offer in this month.
      </p>
    );
  return (
    <>
      <PlanDetail detail={answer.myPlanDetail} />
      <NetCost cost={answer.myNetCost} />
    </>
  );
}
