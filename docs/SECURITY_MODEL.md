# Security model

This describes who can reach what, and what enforces it. The decisions behind it are in [ADR-0015](adr/0015-sign-in-and-sessions.md), [ADR-0016](adr/0016-tenancy-and-privacy-boundary.md), [ADR-0017](adr/0017-graphql-authorization.md) and [ADR-0018](adr/0018-policy-versions.md). Every person and employer in the system is synthetic.

## Trust boundaries

| Boundary                     | What crosses it             | What is trusted                                                                             |
| ---------------------------- | --------------------------- | ------------------------------------------------------------------------------------------- |
| Browser to web app           | Session cookie, form fields | Nothing until the session row is found. State changes also need the right `Origin`.         |
| Web app to identity provider | Authorization code, tokens  | Standard OpenID Connect answers, after state, nonce, PKCE, signature and claims are checked |
| Web app to API               | Access token                | Nothing else. The API verifies the token itself and does not trust the web app.             |
| API to database              | Queries as `benefitiq_app`  | Row policies decide which rows exist for the user. A mistake in a query cannot widen that.  |
| Operator to database         | Migrations, seed, imports   | Separate roles. Row policies bind the owner too.                                            |

The identity provider proves who someone is. It never says what they may do: roles and employers come from the database only, and any role or tenant claim in a token is ignored.

## From a request to rows

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Web app
  participant A as API
  participant I as Identity provider
  participant D as PostgreSQL
  B->>W: Request with an opaque session id
  W->>D: Find the hash of the id (benefitiq_web)
  D-->>W: Encrypted tokens
  opt The access token is about to expire
    W->>I: Refresh, while the session row is locked
    I-->>W: New tokens
  end
  W->>A: GraphQL with the access token
  A->>I: Read signing keys, if not cached
  A->>A: Check signature, issuer, audience, times
  A->>D: Find the user by issuer and subject
  D-->>A: User, membership, linked employee
  A->>A: Check the @access rule of the operation
  A->>D: BEGIN, set app.user_id and app.tenant_id for this transaction
  D-->>A: Only rows that the policies allow
  A->>D: COMMIT, which clears both settings
  A-->>W: Answer
  W-->>B: Rendered page, without tokens
```

- **Tenant context** is the employer in the user's own membership row.
- **Subject context** is the user, and through them the employee record linked to them.
- No argument, header, cookie or query parameter can set either. No operation accepts a tenant or user.
- `packages/database` accepts only a principal that it resolved itself. The API cannot reach the connection pool; a module rule and the package's exports prevent it.
- Settings that outlive a transaction are forbidden by a lint rule and a test that scans the source, because a pooled connection would carry them to the next user.

## Who sees what

| Data                                                                | Employer roles of the tenant | The employee | Other employees | Other tenants |
| ------------------------------------------------------------------- | ---------------------------- | ------------ | --------------- | ------------- |
| Fields in the next table                                            | Yes                          | Their own    | No              | No            |
| Household income, dependents with dates of birth, residence history | **No**                       | Their own    | No              | No            |
| Result of the employee premium tax credit test                      | **No**                       | Their own    | No              | No            |
| Published ICHRA terms and worksites                                 | Yes                          | Yes          | Yes             | No            |
| Draft ICHRA terms                                                   | Yes                          | No           | No              | No            |
| An amount promised to one employee                                  | Yes                          | Their own    | No              | No            |

The database enforces every row but the third, which the API's schema enforces: no type that an employer can reach has a field for it, and a test walks those types. An employer administrator who could run any SQL as the API's role would still read no household data.

### Why an employer may see each field

| Field in `app.employee`                | Why the employer needs it                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Name, employment status, classes       | It decides who is offered an ICHRA. Classes follow 26 CFR 54.9802-4(d).                                                                                                  |
| Worksites                              | The location safe harbor uses the primary site of employment, proposed 26 CFR 54.4980H-5(f)(6).                                                                          |
| Pay and wages                          | The W-2 and rate-of-pay safe harbors use them.                                                                                                                           |
| Own date of birth                      | The safe harbor uses the employee's age, proposed 26 CFR 54.4980H-5(f)(7). Allowances may rise with age within the 3:1 limit of 26 CFR 54.9802-4(c)(3).                  |
| Number of dependents, by date          | Allowances may rise with the number of dependents, 26 CFR 54.9802-4(c)(3). The employer sees the number, not who they are.                                               |
| County and ZIP code of record, by date | The location rule for people who work remotely, proposed 26 CFR 54.4980H-5(f)(6). It is what the employee gave to payroll, not the residence history in the private row. |
| Hire date, first month of the ICHRA    | The rule for new hires, 26 CFR 54.9802-4(d)(5), and the date on which the safe harbor reads the age.                                                                     |

The employee premium tax credit test uses household income, so its result would reveal something about that income. Employers never see it, for one person or in a total.

### Rule for later features

Employers may see whether coverage was substantiated and how much was reimbursed. They never see which plan an employee chose or considered, plan details in a coverage record, care scenarios, browsing activity or any health information. New tables that hold such data must use the same policy as `app.employee_private`.

## Row policies

Every table below has row-level security enabled and forced. Without context, each returns no rows and rejects writes.

| Table                                              | A row is visible when                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `app.tenant`                                       | It is the current tenant                                                                               |
| `app.app_user`                                     | It is the current user, or matches the issuer and subject of the verified token                        |
| `app.membership`                                   | It is in the current tenant, or belongs to the current user                                            |
| `app.platform_role`                                | It belongs to the current user                                                                         |
| `app.employee`                                     | It is in the current tenant, **and** it is linked to the current user or the user has an employer role |
| `app.employee_private`                             | It is in the current tenant, **and** its employee is linked to the current user                        |
| `app.audit_event`                                  | It is in the current tenant. A new row must also name the current user as its actor.                   |
| `app.worksite`                                     | It is in the current tenant                                                                            |
| `app.ichra_policy_version`                         | It is in the current tenant, **and** it is published or the user has an employer role                  |
| `app.ichra_policy_class`, `ichra_policy_allowance` | Its policy version is visible                                                                          |
| `app.ichra_policy_individual_amount`               | Its policy version **and** its employee are visible                                                    |

Foreign keys between tenant tables include the tenant, so a row cannot refer to another tenant's row. A user has at most one membership, because `user_id` is the key of that table.

## Grants

| Object                                                              | `benefitiq_app`                                              | `benefitiq_web`                                   | `benefitiq_importer`                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------ |
| `app.schema_info`                                                   | SELECT                                                       | None                                              | None                                       |
| `app.worksite` and the four `app.ichra_policy_*` tables             | SELECT                                                       | None                                              | None                                       |
| `app.employee_private`                                              | SELECT; UPDATE of `household_income` and `household_members` | None                                              | None                                       |
| `app.tenant`, `app_user`, `membership`, `platform_role`, `employee` | SELECT                                                       | None                                              | None                                       |
| `app.audit_event`                                                   | SELECT; INSERT except `id` and `occurred_at`                 | None                                              | None                                       |
| `auth.session`                                                      | None                                                         | SELECT, INSERT, DELETE; UPDATE of `sealed_tokens` | None                                       |
| `plan.published_*` views                                            | SELECT                                                       | None                                              | None                                       |
| `plan` tables                                                       | None                                                         | None                                              | SELECT and INSERT; UPDATE of status fields |

No role has `SUPERUSER` or `BYPASSRLS`, and only `benefitiq_owner` can create objects. There are no default privileges. The API's role cannot read sessions, and the web app's role cannot read people.

## Sign-in and sessions

- Authorization Code with PKCE, state and nonce. The three values wait in an encrypted cookie for at most 10 minutes.
- The browser holds a random 256-bit session id and never an access or refresh token. The database stores a SHA-256 hash of the id, and the tokens encrypted with AES-256-GCM under `SESSION_KEY`. The encryption is tied to the row, so tokens copied to another session do not open.
- The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/` and lasts 8 hours. Over HTTPS it is also `Secure` and carries the `__Host-` prefix. Plain HTTP is accepted only for `127.0.0.1` and `localhost`; the web app refuses to start otherwise.
- Each sign-in creates a new id and deletes the session it replaces. Sign-out deletes the row, then ends the provider's session.
- No token passes through the browser at sign-out. The web app revokes the refresh token itself, which ends Keycloak's session, and then sends the browser to the provider's sign-out address with only the client id and the return address. A provider that keeps its session after a revocation asks the person to confirm there. The ID token is checked at sign-in and not stored.
- A `POST` whose `Origin` is not `WEB_BASE_URL` is refused, including one without an `Origin`.
- After sign-in, only a path on this site is followed.

## Tokens

The API accepts `RS256` only, with a published key of the configured issuer. It requires `iss`, `aud`, `sub`, `exp` and `iat`, checks `nbf` when present, and allows 10 seconds of clock difference. A bad token fails the request even when the operation is public.

Signing keys are cached for 10 minutes. An unknown key id causes a new request at most every 30 seconds, so a rotated key works without a restart and made-up ids cannot flood the provider.

## When something is down

| Failure                              | What happens                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Identity provider, at sign-in        | The sign-in page says that signing in does not work now. The web app asks the provider before it sends anyone there.      |
| Identity provider, while signed in   | Work continues until the access token expires, at most 5 minutes. Then pages say they are unavailable. The session stays. |
| Identity provider, seen from the API | Tokens are verified with cached keys for up to 10 minutes. After that the API answers 503 and accepts nothing.            |
| Database or API, at sign-in          | No session is given to the browser, and none is left behind.                                                              |
| Identity provider, at sign-out       | The session here ends. The provider's own session may stay open until it expires, which is logged.                        |
| API, at sign-out                     | The session ends anyway. The missing audit record is logged.                                                              |
| Database, at sign-out                | The page says that the person is still signed in.                                                                         |

If the web app stops between using a refresh token and storing the new one, that session ends at its next refresh, because the provider accepts a refresh token once.

## Audit

`app.audit_event` is append-only. The runtime role can only add and read rows, and a trigger rejects `UPDATE`, `DELETE` and `TRUNCATE` for every role, including the owner. The database superuser, or an owner who changes the schema, could still remove the trigger.

Sign-in, sign-out and each change that an employee makes to their household are recorded, which are all the state changes there are. The record of a household change names the employee and holds none of the values. The actor and tenant come from the principal, and the row policy rejects any other actor. The request id is the one in the API's log and response; an id sent by a client is ignored.

A user without an employer has no tenant to record against, so their sign-in appears in the API's request log only.

## Background jobs, when they exist

A job message carries a reference and never a tenant or user to act for. The worker reads the job's database record, takes the tenant and subject from it, checks that they still belong together, and opens the same kind of transaction as the API. It gets its own database role with its own grants.

## Local identity provider

Keycloak runs in development mode with a realm of invented users that share one placeholder password. It listens on `127.0.0.1`. Development mode is not suitable for a deployment, which needs a managed provider; only the issuer, client and key addresses change.
