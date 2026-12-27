# Known limitations

## Product

- There is no plan data, calculation, sign-in, enrollment or AI feature yet.
- The web page is static and does not call the API.
- Exchange PUFs leave out State-based Exchanges that do not use the federal platform, so coverage will not be nationwide.
- Public plan data does not include procedure prices. Cost estimates will depend on assumed allowed amounts.

## Security and operations

- The API has no authentication. It listens on `127.0.0.1` by default and exposes no sensitive data.
- Database connections do not use TLS. This is acceptable only for the local container.
- A single local `.env` holds the superuser, owner and runtime passwords. A deployment must give the API process only the runtime password.
- GraphQL has no depth, complexity or rate limits. The schema currently has one constant query.
- The web app sets no content security policy yet.
- The database image is pinned by tag. Its digest is recorded in `docker/compose.yaml` but not enforced.
- `/readyz` reports a missing database, not a pending migration.

## Verification

- The continuous integration workflow has been linted but has not run on GitHub Actions.
- Development and testing so far have been on Windows 11 with Docker Desktop only.
- Browser tests use Chromium only.
- Accessibility has been checked with axe only, not with a screen reader.

## Legal

- No project license has been chosen.
- Reuse terms for several CMS materials are unconfirmed. See [Data sources](DATA_SOURCES.md).
- Rule parameters listed in [Domain research](DOMAIN_RESEARCH.md) have not been reviewed by an insurance or tax professional.
