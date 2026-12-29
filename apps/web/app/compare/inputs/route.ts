import { ComparisonDataDocument } from '../../../graphql/generated/graphql';
import { months } from '../../../lib/months';
import { answerScript } from '../../../server/json';

/** What the browser needs to calculate a comparison: public plan data and the person's own facts. */
export function GET(request: Request): Promise<Response> | Response {
  const month = months.find((item) => item === new URL(request.url).searchParams.get('month'));
  if (!month) return new Response('There is no such month.', { status: 400 });
  return answerScript('comparison inputs', async (ask) => {
    const { myComparisonData } = await ask(ComparisonDataDocument, { month });
    return myComparisonData;
  });
}
