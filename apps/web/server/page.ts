import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  ViewerDocument,
  type TypedDocumentString,
  type ViewerQuery,
} from '../graphql/generated/graphql';
import { RefusedError, UnavailableError } from './errors';
import { getServices } from './index';

export type Viewer = ViewerQuery['viewer'];
export type Audience = 'EMPLOYEE' | 'EMPLOYER' | 'ANYONE';

/** Runs one operation with the token of the session. */
export type Ask = <Result, Variables>(
  operation: TypedDocumentString<Result, Variables>,
  variables: Variables,
) => Promise<Result>;

export type Opened =
  | { readonly state: 'ready'; readonly viewer: Viewer; readonly ask: Ask }
  | { readonly state: 'other-role'; readonly viewer: Viewer }
  | { readonly state: 'unavailable'; readonly viewer: null };

export type Session =
  | { readonly state: 'signed-out' | 'expired' | 'unavailable' }
  | { readonly state: 'open'; readonly ask: Ask };

/** Finds the session of the current request and a token that still works. */
export async function openSession(): Promise<Session> {
  // Read first, which tells a build that the page depends on the request.
  const jar = await cookies();
  const { api, auth, log } = getServices();
  const id = jar.get(auth.cookieName)?.value;
  if (!id) return { state: 'signed-out' };
  try {
    const token = await auth.accessToken(id);
    if (!token) return { state: 'expired' };
    return {
      state: 'open',
      ask: (operation, variables) => api(token, operation, variables),
    };
  } catch (error) {
    if (!(error instanceof UnavailableError)) throw error;
    log('a session could not be read', error);
    return { state: 'unavailable' };
  }
}

/** Sends the person to sign in, and back to `path` afterwards. */
export function goToSignIn(state: 'signed-out' | 'expired', path: string): never {
  redirect(getServices().auth.signInPage(state === 'expired' ? 'expired' : null, path));
}

/** The answer of the API, or null when it cannot be had now. A refused token means a new sign-in. */
export async function answerFor<T>(path: string, work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof UnavailableError) {
      getServices().log(`${path.split('?', 1)[0] ?? ''} could not load`, error);
      return null;
    }
    if (!(error instanceof RefusedError)) throw error;
  }
  return goToSignIn('expired', path);
}

const audienceOf = (role: Viewer['role']): Audience | null =>
  role === null ? null : role === 'EMPLOYEE' ? 'EMPLOYEE' : 'EMPLOYER';

export async function openPage(path: string, audience: Audience): Promise<Opened> {
  const session = await openSession();
  if (session.state === 'unavailable') return { state: 'unavailable', viewer: null };
  if (session.state !== 'open') return goToSignIn(session.state, path);
  const { ask } = session;
  const answer = await answerFor(path, () => ask(ViewerDocument, {}));
  if (!answer) return { state: 'unavailable', viewer: null };
  const { viewer } = answer;
  return audience === 'ANYONE' || audienceOf(viewer.role) === audience
    ? { state: 'ready', viewer, ask }
    : { state: 'other-role', viewer };
}
