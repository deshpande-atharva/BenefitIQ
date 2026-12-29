/** The database, the API or the identity provider cannot be used now. Trying again may help. */
export class UnavailableError extends Error {
  override name = 'UnavailableError';
}

/** The identity provider or the API does not accept the sign-in. */
export class RefusedError extends Error {
  override name = 'RefusedError';
}
