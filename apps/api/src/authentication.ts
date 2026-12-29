import type { TokenIdentity } from '@benefitiq/database/runtime';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import type { RuntimeConfig } from './config.ts';

/** The token is malformed, forged, expired or meant for someone else. */
export class InvalidTokenError extends Error {
  override name = 'InvalidTokenError';
}

/** The provider's keys could not be read, so nothing can be said about the token. */
export class VerificationUnavailableError extends Error {
  override name = 'VerificationUnavailableError';
}

export type TokenVerifier = (token: string) => Promise<TokenIdentity>;

export interface VerifierOptions {
  /** The shortest time between two key requests that an unknown key id can cause. */
  readonly keyCooldownMs?: number;
  /** Keys older than this are read again. If that fails, tokens are refused. */
  readonly keyMaxAgeMs?: number;
  readonly now?: () => Date;
}

const maximumTokenLength = 8_192;

export function createTokenVerifier(
  config: Pick<RuntimeConfig, 'OIDC_ISSUER' | 'OIDC_JWKS_URI' | 'OIDC_AUDIENCE'>,
  options: VerifierOptions = {},
): TokenVerifier {
  const keys = createRemoteJWKSet(new URL(config.OIDC_JWKS_URI), {
    cooldownDuration: options.keyCooldownMs ?? 30_000,
    cacheMaxAge: options.keyMaxAgeMs ?? 600_000,
    timeoutDuration: 3_000,
  });
  return async (token) => {
    if (token.length > maximumTokenLength) throw new InvalidTokenError('The token is too long');
    let subject: string | undefined;
    try {
      const { payload } = await jwtVerify(token, keys, {
        issuer: config.OIDC_ISSUER,
        audience: config.OIDC_AUDIENCE,
        // An explicit list, so neither "none" nor a shared-secret algorithm is ever tried.
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat'],
        clockTolerance: 10,
        // Also refuses a token issued in the future.
        maxTokenAge: 3_600,
        ...(options.now ? { currentDate: options.now() } : {}),
      });
      subject = payload.sub;
    } catch (error) {
      const refused =
        error instanceof errors.JWTClaimValidationFailed ||
        error instanceof errors.JWTExpired ||
        error instanceof errors.JWTInvalid ||
        error instanceof errors.JWSInvalid ||
        error instanceof errors.JWSSignatureVerificationFailed ||
        error instanceof errors.JOSEAlgNotAllowed ||
        error instanceof errors.JOSENotSupported ||
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JWKSMultipleMatchingKeys;
      if (refused) throw new InvalidTokenError(error.code, { cause: error });
      throw new VerificationUnavailableError('The signing keys are not available', {
        cause: error,
      });
    }
    if (!subject) throw new InvalidTokenError('The token has no subject');
    return { issuer: config.OIDC_ISSUER, subject };
  };
}

/** Null when there is no such header. Throws when it is not a bearer token. */
export function bearerToken(header: string | undefined): string | null {
  if (header === undefined) return null;
  const token = /^Bearer ([\w.~+/-]+=*)$/i.exec(header)?.[1];
  if (token === undefined) throw new InvalidTokenError('The header is not a bearer token');
  return token;
}
