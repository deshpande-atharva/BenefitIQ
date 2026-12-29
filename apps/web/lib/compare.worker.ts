import {
  compareForEmployee,
  fromExactJson,
  type OwnInputs,
  type PlanSnapshot,
} from '@benefitiq/rules';
import { resultHash } from '@benefitiq/rules/hash';
import { presentComparison, type ComparisonView } from '@benefitiq/rules/present';
import type { Choices } from './choices';

export type WorkerRequest =
  | { readonly kind: 'inputs'; readonly month: string; readonly data: string }
  | { readonly kind: 'compare'; readonly id: number; readonly choices: Choices };
export interface WorkerAnswer {
  readonly id: number;
  /** Null when the choices or the inputs cannot be used. */
  readonly view: ComparisonView | null;
}

/** The plan data and the employee's inputs that the server uses, by month. */
const inputs = new Map<string, { snapshot: PlanSnapshot; own: OwnInputs }>();

async function compare({ month, ...choices }: Choices): Promise<ComparisonView | null> {
  const found = inputs.get(month);
  if (!found) return null;
  const result = compareForEmployee(found.snapshot, found.own, choices);
  if (result.status === 'INVALID') return null;
  return presentComparison(result, found.snapshot, await resultHash(result));
}

/** Runs the engine beside the page, so that the page keeps answering while it calculates. */
self.addEventListener('message', ({ data: request }: MessageEvent<WorkerRequest>) => {
  if (request.kind === 'inputs') {
    const read = fromExactJson(request.data) as { snapshot: PlanSnapshot; own: OwnInputs };
    inputs.set(request.month, read);
    return;
  }
  const { id, choices } = request;
  const answer = (view: ComparisonView | null) => {
    self.postMessage({ id, view } satisfies WorkerAnswer);
  };
  compare(choices).then(answer, (error: unknown) => {
    console.error('The comparison failed in the browser', error);
    answer(null);
  });
});
