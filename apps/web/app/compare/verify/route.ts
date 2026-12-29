import { z } from 'zod';
import { ComparisonDocument, ComparisonHashDocument } from '../../../graphql/generated/graphql';
import { readChoices } from '../../../lib/choices';
import type { Verification } from '../../../lib/verification';
import { getServices } from '../../../server';
import { answerScript } from '../../../server/json';

const bodySchema = z.object({
  /** The query of the page's address, which holds the choices. */
  choices: z.string().max(2_000),
  hash: z.string().regex(/^[\da-f]{64}$/),
});

const paramsOf = (query: string) => {
  const params = new URLSearchParams(query);
  return Object.fromEntries([...new Set(params.keys())].map((name) => [name, params.getAll(name)]));
};

/**
 * Calculates the same comparison on the server and compares the hashes. The hash from the browser
 * is only compared here. The API never sees it, and the server's result is the one that counts.
 */
export async function POST(request: Request): Promise<Response> {
  const { auth, log } = getServices();
  if (!auth.fromThisSite(request))
    return new Response('The request came from another site.', { status: 403 });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response('The request is not valid.', { status: 400 });
  const { month, scenarioIds, multiplier, decision, variation } = readChoices(
    paramsOf(body.data.choices),
  );
  const input = { month, scenarioIds: [...scenarioIds], multiplier, decision, variation };
  return answerScript('comparison check', async (ask): Promise<Verification> => {
    const { myComparison: served } = await ask(ComparisonHashDocument, { input });
    if (served.resultHash === body.data.hash) return { match: true };
    log(
      'the browser and the server calculated different comparisons',
      new Error(
        `browser ${body.data.hash}, server ${served.resultHash ?? 'none'}, scenarios ${scenarioIds.join(' ')}, multiplier ${multiplier}`,
      ),
    );
    const { myComparison: comparison } = await ask(ComparisonDocument, { input });
    return { match: false, comparison };
  });
}
