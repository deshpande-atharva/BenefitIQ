# Third-party notices

Production dependency licenses, taken from `pnpm -r licenses list --prod` on Windows x64 for the committed lockfile. Platform-specific packages differ on other systems.

| License       | Packages | Names                                                                                                                          |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| MIT           | 102      | Includes Next.js, React, GraphQL.js, GraphQL Yoga, DataLoader, Kysely, pg, pino, Zod, csv-parse, yauzl, openid-client and jose |
| ISC           | 7        | electron-to-chromium, lru-cache, pg-int8, picocolors, semver, split2, yallist                                                  |
| Apache-2.0    | 2        | @swc/helpers, baseline-browser-mapping                                                                                         |
| BSD-3-Clause  | 1        | source-map-js                                                                                                                  |
| 0BSD          | 1        | tslib                                                                                                                          |
| CC-BY-4.0     | 1        | caniuse-lite                                                                                                                   |
| BlueOak-1.0.0 | 1        | sax                                                                                                                            |

No package reported an unknown or copyleft license.

## Needs review

- **CC-BY-4.0.** `caniuse-lite` data requires attribution: browser support data from [caniuse.com](https://caniuse.com), packaged by the Browserslist project.

## Excluded packages

Next.js declares `sharp` as an optional dependency for image optimization. Its prebuilt binaries include libvips under LGPL-3.0-or-later. An override in `pnpm-workspace.yaml` removes it, and `images.unoptimized` is set because the app does not optimize images. Removing that override brings the LGPL obligations back for any distributed build.

## NOTICE files

A search of installed packages found NOTICE files only in development dependencies: Playwright, bare-path and docker-compose. None is distributed with BenefitIQ. The search must be repeated for any distributed artifact.

## Container images

PostgreSQL, Keycloak, gitleaks and actionlint images are pulled for development and are not redistributed.
