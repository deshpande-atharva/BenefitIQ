import { InputError, RefusedError, UnavailableError } from './errors';
import { getServices } from './index';
import { openSession, type Ask } from './page';

const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Answers a script of this site with data of the signed-in person. */
export async function answerScript(
  what: string,
  work: (ask: Ask) => Promise<unknown>,
): Promise<Response> {
  const session = await openSession();
  if (session.state === 'unavailable') return reply(503, { error: 'unavailable' });
  if (session.state !== 'open') return reply(401, { error: 'signed_out' });
  try {
    return reply(200, await work(session.ask));
  } catch (error) {
    if (error instanceof RefusedError) return reply(401, { error: 'signed_out' });
    if (error instanceof InputError) return reply(400, { error: error.message });
    if (!(error instanceof UnavailableError)) throw error;
    getServices().log(`${what} could not load`, error);
    return reply(503, { error: 'unavailable' });
  }
}
