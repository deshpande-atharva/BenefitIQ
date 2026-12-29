import * as oidc from 'openid-client';
import { z } from 'zod';
import type { WebConfig } from './config';
import { RefusedError, UnavailableError } from './errors';

export const tokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Milliseconds since the epoch. */
  accessExpiresAt: z.number(),
});
export type Tokens = z.infer<typeof tokensSchema>;

export interface SignInChecks {
  readonly state: string;
  readonly nonce: string;
  readonly verifier: string;
}

type TokenResponse = oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers;

function readTokens(response: TokenResponse): Tokens {
  const lifetime = response.expiresIn();
  if (!response.refresh_token || lifetime === undefined)
    throw new RefusedError('The provider left out a token');
  return {
    accessToken: response.access_token,
    refreshToken: response.refresh_token,
    accessExpiresAt: Date.now() + lifetime * 1000,
  };
}

/** Sorts out answers that will not change from failures that may pass. */
function explain(error: unknown): Error {
  if (error instanceof RefusedError) return error;
  const refused =
    error instanceof oidc.AuthorizationResponseError ||
    (error instanceof oidc.ResponseBodyError && error.status < 500) ||
    (error instanceof oidc.ClientError &&
      !['OAUTH_TIMEOUT', 'OAUTH_RESPONSE_IS_NOT_CONFORM', 'OAUTH_PARSE_ERROR'].includes(
        error.code ?? 'OAUTH_TIMEOUT',
      ));
  return refused
    ? new RefusedError('The provider refused', { cause: error })
    : new UnavailableError('The provider is unavailable', { cause: error });
}

/** Standard OpenID Connect only, so another provider can replace the local one. */
export function createProvider(config: WebConfig) {
  const redirectUri = `${config.WEB_BASE_URL}/auth/callback`;
  let discovered: Promise<oidc.Configuration> | undefined;

  const configuration = (): Promise<oidc.Configuration> => (discovered ??= discover());

  const discover = (): Promise<oidc.Configuration> =>
    oidc
      .discovery(
        new URL(config.OIDC_ISSUER),
        config.OIDC_CLIENT_ID,
        undefined,
        oidc.ClientSecretPost(config.OIDC_CLIENT_SECRET),
        {
          timeout: 5,
          execute: [
            // Checks the signature of ID tokens as well as their claims.
            oidc.enableNonRepudiationChecks,
            // Marked as deprecated to discourage it. The configuration permits it on this machine only.
            // eslint-disable-next-line @typescript-eslint/no-deprecated
            ...(config.OIDC_ISSUER.startsWith('http:') ? [oidc.allowInsecureRequests] : []),
          ],
        },
      )
      .catch((error: unknown) => {
        // The next request tries again.
        discovered = undefined;
        throw new UnavailableError('The provider is unavailable', { cause: error });
      });

  return {
    /** `freshSignIn` asks for the password again, so that someone can change accounts. */
    async startSignIn(freshSignIn: boolean): Promise<{ checks: SignInChecks; url: URL }> {
      // Asked every time, so that nobody is sent to a provider that does not answer.
      const provider = await (discovered = discover());
      const checks = {
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
      };
      const url = oidc.buildAuthorizationUrl(provider, {
        redirect_uri: redirectUri,
        scope: 'openid',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(checks.verifier),
        code_challenge_method: 'S256',
        ...(freshSignIn ? { prompt: 'login' } : {}),
      });
      return { checks, url };
    },

    async finishSignIn(search: string, checks: SignInChecks): Promise<Tokens> {
      const provider = await configuration();
      try {
        return readTokens(
          await oidc.authorizationCodeGrant(provider, new URL(`${redirectUri}${search}`), {
            expectedState: checks.state,
            expectedNonce: checks.nonce,
            pkceCodeVerifier: checks.verifier,
          }),
        );
      } catch (error) {
        throw explain(error);
      }
    },

    async refresh(tokens: Tokens): Promise<Tokens> {
      const provider = await configuration();
      try {
        return readTokens(await oidc.refreshTokenGrant(provider, tokens.refreshToken));
      } catch (error) {
        throw explain(error);
      }
    },

    /** Ends the tokens without the browser. A provider may end its own session with them. */
    async revoke(tokens: Tokens): Promise<void> {
      const provider = await configuration();
      try {
        await oidc.tokenRevocation(provider, tokens.refreshToken, {
          token_type_hint: 'refresh_token',
        });
      } catch (error) {
        throw explain(error);
      }
    },

    /** Names the client and no token. A provider that still has a session asks to confirm. */
    async signOutUrl(): Promise<URL> {
      return oidc.buildEndSessionUrl(await configuration(), {
        post_logout_redirect_uri: `${config.WEB_BASE_URL}/`,
      });
    },
  };
}

export type Provider = ReturnType<typeof createProvider>;
