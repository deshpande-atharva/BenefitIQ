# Third-party notices

Production dependency licenses, taken from `pnpm -r licenses list --prod` on Windows x64 for the committed lockfile. Platform-specific packages differ on other systems.

| License                          | Packages | Names                                                                         |
| -------------------------------- | -------- | ----------------------------------------------------------------------------- |
| MIT                              | 95       | Includes Next.js, React, GraphQL.js, GraphQL Yoga, Kysely, pg, pino and Zod   |
| ISC                              | 7        | electron-to-chromium, lru-cache, pg-int8, picocolors, semver, split2, yallist |
| Apache-2.0                       | 4        | @swc/helpers, baseline-browser-mapping, detect-libc, sharp                    |
| BSD-3-Clause                     | 1        | source-map-js                                                                 |
| 0BSD                             | 1        | tslib                                                                         |
| CC-BY-4.0                        | 1        | caniuse-lite                                                                  |
| Apache-2.0 AND LGPL-3.0-or-later | 1        | @img/sharp-win32-x64                                                          |

No package reported an unknown license.

## Needs review

- **LGPL-3.0-or-later (weak copyleft).** Next.js installs `sharp` as an optional dependency for image optimization. Its Windows binary includes libvips, and on Linux the same library arrives as `@img/sharp-libvips-linux-x64`, also LGPL-3.0-or-later. BenefitIQ does not use image optimization. Distributing a container image or bundle that includes these binaries would carry LGPL obligations. The alternative is to exclude the optional packages.
- **CC-BY-4.0.** `caniuse-lite` data requires attribution: browser support data from [caniuse.com](https://caniuse.com), packaged by the Browserslist project.

## NOTICE files

A search of installed packages found NOTICE files only in development dependencies: Playwright, bare-path and docker-compose. None is distributed with BenefitIQ. The search must be repeated for any distributed artifact.

## Container images

PostgreSQL, gitleaks and actionlint images are pulled for development and are not redistributed.
