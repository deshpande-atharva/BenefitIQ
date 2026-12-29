'use server';

import { headers } from 'next/headers';
import {
  UpdateHouseholdDocument,
  type UpdateHouseholdMutation,
} from '../../graphql/generated/graphql';
import { inputFrom, readDraft, type FieldProblem, type HouseholdDraft } from '../../lib/household';
import { getServices } from '../../server';
import { answerFor, goToSignIn, openSession } from '../../server/page';

export interface Saved {
  readonly state: 'new' | 'saved' | 'rejected' | 'unavailable' | 'refused';
  readonly draft: HouseholdDraft;
  readonly problems: readonly FieldProblem[];
  readonly result: UpdateHouseholdMutation['updateMyHousehold'] | null;
  /** Counts the answers, so that the same answer twice is noticed. */
  readonly attempt: number;
}

export async function saveHousehold(previous: Saved, form: FormData): Promise<Saved> {
  const draft = readDraft(form);
  const answer = (state: Saved['state'], problems: readonly FieldProblem[] = []): Saved => ({
    state,
    draft,
    problems,
    result: null,
    attempt: previous.attempt + 1,
  });
  if (!getServices().auth.fromThisSite({ headers: await headers() })) return answer('refused');
  const input = inputFrom(draft);
  if (Array.isArray(input)) return answer('rejected', input);
  const session = await openSession();
  if (session.state === 'unavailable') return answer('unavailable');
  if (session.state !== 'open') return goToSignIn('expired', '/household');
  const saved = await answerFor('/household', () =>
    session.ask(UpdateHouseholdDocument, { input }),
  );
  if (!saved) return answer('unavailable');
  const result = saved.updateMyHousehold;
  return result.saved ? { ...answer('saved'), result } : answer('rejected', result.problems);
}
