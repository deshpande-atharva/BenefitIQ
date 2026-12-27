# ADR-0007: Version pins and security evidence

Status: Accepted, 2026-12-26

## Context

Next.js published critical fixes repeatedly during 2026. Versions must be exact, justified and easy to revisit.

## Options

1. Version ranges, relying on the lockfile.
2. Exact versions everywhere, updated deliberately.

## Decision

Option 2.

| Component    | Version | Reason                                                                                                                     |
| ------------ | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| Node.js      | 26.15.1 | Active LTS since 2026-10-28; Next.js 16.5 requires 20.9 or later                                                           |
| pnpm         | 12.31.0 | Current release, pinned through `packageManager`                                                                           |
| Next.js      | 16.5.3  | Latest 16.5 patch; newer than 16.5.2, the December 15, 2026 security release                                               |
| React        | 19.3.1  | Within the Next.js peer range `^19.0.0`                                                                                    |
| TypeScript   | 6.0.3   | typescript-eslint 8.77.0 requires a version below 6.1.0, and TypeScript 7 does not yet provide the JavaScript compiler API |
| GraphQL Yoga | 6.2.1   | Supports GraphQL.js 17                                                                                                     |
| PostgreSQL   | 18.7    | See ADR-0003                                                                                                               |

Every other version is exact in the package manifests and lockfile. GitHub Actions are pinned to commit SHAs. Dependency install scripts are denied unless listed in `pnpm-workspace.yaml`. pnpm also rejects releases less than a day old, and no package is exempt.

### Next.js advisories

Fixed in 16.5.2, affecting 16.0.0 through 16.5.1:

| Advisory            | CVE             | Severity | Subject                                                |
| ------------------- | --------------- | -------- | ------------------------------------------------------ |
| GHSA-4f2j-f7g9-g3gf | CVE-2026-154798 | High     | Credential disclosure through Server Action redirects  |
| GHSA-rq6j-fh97-5944 | CVE-2026-154808 | High     | Unsafe `distDir` exposes build artifacts and keys      |
| GHSA-88fg-wmqf-r2vf | CVE-2026-154801 | High     | Denial of service through automatic HEAD handling      |
| GHSA-8887-pcm3-cj28 | CVE-2026-154800 | High     | Denial of service through a crafted TIFF image         |
| GHSA-7v27-pfr2-q832 | CVE-2026-154799 | High     | Denial of service in self-hosted image optimization    |
| GHSA-v7pf-f7p7-pj9g | CVE-2026-154810 | Moderate | Cross-site scripting through link prefetch             |
| GHSA-v3w4-h9c5-whmh | CVE-2026-154809 | Moderate | Middleware authorization bypass                        |
| GHSA-ccxq-p9j9-rxm5 | CVE-2026-154807 | Moderate | Turbopack font fetching trusts compromised authorities |

The advisories published from September through November 2026 that were reviewed list fixes in 16.4.5 or earlier. 16.5.3 is outside every affected range that was read. The official repository shows that v16.5.3 contains v16.5.2: comparing the tags gives 5 commits ahead and 0 behind, with the v16.5.2 commit `48b4194cf6864e85853d656e8f0a12ad090726bc` as the merge base. The five commits are two test changes, one documentation change, one package publishing change and the version bump. `pnpm audit` reported no known vulnerabilities on 2026-12-26.

Sources: [December 2026 security release](https://nextjs.org/blog/december-2026-security-release), [Next.js advisories](https://github.com/vercel/next.js/security/advisories), [16.5.3 release notes](https://github.com/vercel/next.js/releases/tag/v16.5.3), [v16.5.2 to v16.5.3 comparison](https://github.com/vercel/next.js/compare/v16.5.2...v16.5.3), [TypeScript in Next.js](https://nextjs.org/docs/app/api-reference/config/typescript) and [Node.js release schedule](https://github.com/nodejs/Release).

### TypeScript options

`noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` are both enabled; no dependency proved incompatible. `skipLibCheck` is on, so declaration files inside dependencies are not checked. Node.js runs the API's TypeScript directly, which `erasableSyntaxOnly` keeps possible.

ESLint 10 is used with the Next.js and React Hooks plugins directly. `eslint-config-next` also installs plugins such as `eslint-plugin-jsx-a11y`, whose declared peer range ends at ESLint 9. Accessibility is checked in the browser with axe instead.

## Consequences

- Builds are repeatable.
- Updates need deliberate effort, and security releases need monitoring.

## Revisit when

- Any advisory affects a pinned version.
- typescript-eslint supports TypeScript 7.
- Node.js 26 enters maintenance in October 2027.
