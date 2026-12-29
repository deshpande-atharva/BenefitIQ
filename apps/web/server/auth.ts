import { z } from 'zod';
import type { Api } from './api';
import type { WebConfig } from './config';
import { readCookie, sessionCookie, signInCookie, writeCookie } from './cookies';
import { RefusedError } from './errors';
import type { Provider, Tokens } from './provider';
import { safeDestination } from './return-to';
import { seal, unseal } from './seal';
import { sessionLifetimeSeconds, type SessionStore } from './sessions';

export const signInProblems = [
  'expired',
  'refused',
  'unregistered',
  'unavailable',
  'sign-out',
] as const;
export type SignInProblem = (typeof signInProblems)[number];

const signInMinutes = 10;
/** An access token that is about to expire is replaced before it is used. */
const refreshMarginMs = 30_000;

const pendingSchema = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  destination: z.string(),
  expiresAt: z.number(),
});

export interface AuthDependencies {
  readonly config: WebConfig;
  readonly provider: Provider;
  readonly sessions: SessionStore;
  readonly api: Api;
  readonly log: (message: string, error: unknown) => void;
}

const recorded = {
  signIn: z.object({ recordSignIn: z.boolean() }),
  signOut: z.object({ recordSignOut: z.boolean() }),
};

export function createAuth({ config, provider, sessions, api, log }: AuthDependencies) {
  const base = config.WEB_BASE_URL;
  const rules = { secure: base.startsWith('https:') };
  const cookie = sessionCookie(rules);
  const pendingCookie = signInCookie(rules);

  const redirect = (to: string | URL, cookies: readonly string[] = []): Response => {
    const headers = new Headers({
      location: new URL(to, base).href,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    });
    for (const value of cookies) headers.append('set-cookie', value);
    return new Response(null, { status: 303, headers });
  };
  const signInPage = (problem: SignInProblem | null, destination: string): string =>
    `/sign-in?${new URLSearchParams({
      return_to: destination,
      ...(problem ? { problem } : {}),
    }).toString()}`;

  /** Browsers always send Origin with a POST, so a missing one is refused too. */
  const fromThisSite = (request: Request) => request.headers.get('origin') === base;
  const refuseOrigin = () => new Response('The request came from another site.', { status: 403 });

  /** Null when the session is unknown, expired or ended by the provider. */
  const accessToken = async (sessionId: string): Promise<string | null> => {
    const isFresh = (tokens: Tokens) => tokens.accessExpiresAt - refreshMarginMs > Date.now();
    const found = await sessions.find(sessionId);
    if (!found || isFresh(found)) return found?.accessToken ?? null;
    try {
      const tokens = await sessions.replace(sessionId, async (current) =>
        isFresh(current) ? current : provider.refresh(current),
      );
      return tokens?.accessToken ?? null;
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error;
      log('session ended by the provider', error);
      await sessions.remove(sessionId);
      return null;
    }
  };

  return {
    cookieName: cookie.name,
    signInPage,
    accessToken,

    async signIn(request: Request): Promise<Response> {
      if (!fromThisSite(request)) return refuseOrigin();
      const form = await request.formData().catch(() => new FormData());
      const destination = safeDestination(form.get('return_to'), base);
      try {
        const { checks, url } = await provider.startSignIn(form.get('account') === 'other');
        const pending = seal(config.SESSION_KEY, 'sign-in', {
          ...checks,
          destination,
          expiresAt: Date.now() + signInMinutes * 60_000,
        } satisfies z.infer<typeof pendingSchema>);
        return redirect(url, [
          writeCookie(pendingCookie, pending.toString('base64url'), signInMinutes * 60, rules),
        ]);
      } catch (error) {
        log('sign-in could not start', error);
        return redirect(signInPage('unavailable', destination));
      }
    },

    async callback(request: Request): Promise<Response> {
      const cookies = request.headers.get('cookie');
      const sealed = Buffer.from(readCookie(cookies, pendingCookie.name) ?? '', 'base64url');
      const pending = pendingSchema.safeParse(unseal(config.SESSION_KEY, 'sign-in', sealed));
      const done = writeCookie(pendingCookie, '', 0, rules);
      if (!pending.success || pending.data.expiresAt <= Date.now())
        return redirect(signInPage('expired', safeDestination(null, base)), [done]);

      const { destination, ...checks } = pending.data;
      const fail = (problem: SignInProblem, error: unknown) => {
        log(`sign-in failed: ${problem}`, error);
        return redirect(signInPage(problem, destination), [done]);
      };
      let tokens: Tokens;
      try {
        tokens = await provider.finishSignIn(new URL(request.url).search, checks);
      } catch (error) {
        return fail(error instanceof RefusedError ? 'refused' : 'unavailable', error);
      }
      let created: string | undefined;
      try {
        created = await sessions.create(tokens);
        // The browser gets the session only after the API knows the user and has recorded it.
        await api(tokens.accessToken, 'mutation { recordSignIn }', recorded.signIn);
        const previous = readCookie(cookies, cookie.name);
        if (previous) await sessions.remove(previous);
      } catch (error) {
        if (created !== undefined)
          await sessions.remove(created).catch((failure: unknown) => {
            log('an unused session was left to expire', failure);
          });
        return fail(error instanceof RefusedError ? 'unregistered' : 'unavailable', error);
      }
      return redirect(destination, [
        done,
        writeCookie(cookie, created, sessionLifetimeSeconds, rules),
      ]);
    },

    async signOut(request: Request): Promise<Response> {
      if (!fromThisSite(request)) return refuseOrigin();
      const clear = writeCookie(cookie, '', 0, rules);
      const id = readCookie(request.headers.get('cookie'), cookie.name);
      if (!id) return redirect('/', [clear]);
      let tokens: Tokens | null;
      try {
        // Recording needs a current token, but a failure must not keep the session alive.
        try {
          const token = await accessToken(id);
          if (token) await api(token, 'mutation { recordSignOut }', recorded.signOut);
        } catch (error) {
          log('a sign-out was not recorded', error);
        }
        tokens = await sessions.find(id);
        await sessions.remove(id);
      } catch (error) {
        // The session still works, so the browser keeps it and the person is told.
        log('sign-out failed', error);
        return redirect(signInPage('sign-out', safeDestination(null, base)));
      }
      try {
        if (!tokens) return redirect('/', [clear]);
        await provider.revoke(tokens);
        return redirect(await provider.signOutUrl(), [clear]);
      } catch (error) {
        log('the provider session was left open', error);
        return redirect('/', [clear]);
      }
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;
