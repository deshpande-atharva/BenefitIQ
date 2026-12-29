export const defaultDestination = '/account';

/** A path of this site to go to after sign-in. Anything else becomes the default. */
export function safeDestination(value: unknown, baseUrl: string): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return defaultDestination;
  let url: URL;
  try {
    url = new URL(value, baseUrl);
  } catch {
    return defaultDestination;
  }
  // Read back from the parsed address, because browsers treat "/\" and "/<tab>/" as "//".
  const path = `${url.pathname}${url.search}`;
  const stays = url.origin === baseUrl && !path.startsWith('//') && !/^\/auth(\/|$)/.test(path);
  return stays ? path : defaultDestination;
}
