# ADR-0015: Sign-in through the web server with openid-client

Status: Accepted, 2026-12-28

## Context

People sign in through an OpenID Connect provider. The web app needs the resulting tokens to call the API, but a token in the browser can be stolen by any script that runs there. Our database already decides roles and employers, so the library must not bring its own user model.

## Options

Reviewed on 2026-12-28 from the npm registry and the [OSV database](https://osv.dev):

| Option              | Last release | Advisories | Assessment                                                                                                        |
| ------------------- | ------------ | ---------- | ----------------------------------------------------------------------------------------------------------------- |
| openid-client 6.9.1 | 2026-11-20   | 0          | OpenID Connect client that works in route handlers. Leaves sessions to us.                                        |
| oauth4webapi 3.8.9  | 2026-11-20   | 0          | The layer below openid-client. Same checks with more code of our own.                                             |
| next-auth 4.24.15   | 2026-07-20   | 14         | Two advisories from July 2026 concern state, nonce and PKCE cookies and token reading. Sessions follow its model. |
| better-auth 1.7.32  | 2026-12-23   | 27         | Full user and account system of its own, which would duplicate ours.                                              |
| iron-session 9.1.1  | 2026-11-23   | 0          | Sessions only, kept in the cookie. They cannot be ended from the server.                                          |
| arctic 3.7.0        | 2025-05-21   | 0          | Few releases, and it leaves ID token checks to the caller.                                                        |

The API needs only token verification: jose 6.3.1, by the same author as openid-client, which also depends on it. Its three advisories are fixed in this version.

openid-client and jose do not depend on a Next.js version, because route handlers use the web standard `Request` and `Response`. The combination was tested with Next.js 16.5.3 in a production build.

## Decision

- `openid-client` in route handlers of `apps/web`, with ID token signature checks turned on. By default it relies on TLS for those.
- Our own session table in schema `auth`, reached with a role that can read nothing else. [Security model](../SECURITY_MODEL.md#sign-in-and-sessions) lists the properties.
- The page that shows data checks the session itself. No middleware is involved, because past Next.js advisories include middleware bypasses.
- `jose` in `apps/api`, which verifies every token again.
- Keycloak 26.8.4 as the local provider. After loading the realm it used 684 MiB without a limit and 601 MiB with a 1 GiB limit. No Keycloak-specific claim or endpoint is used by the apps.

## Consequences

- We own about 700 lines of sign-in, session and API client code and its tests.
- Every page load reads the session table, and a session can be ended at once.
- Each sign-in asks the provider for its metadata first, which costs one request and avoids sending people to a provider that is down.
- Changing `SESSION_KEY` signs everyone out.
- The end-to-end tests need the provider, which takes about a minute to start on the development machine. One run shares one instance.

## Revisit when

- A managed provider is chosen for deployment.
- Someone needs to stay signed in for longer than 8 hours, or to see and end their other sessions.
