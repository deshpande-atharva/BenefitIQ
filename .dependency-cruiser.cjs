/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'web-must-not-import-api',
      comment:
        'The web app talks to the API over its public GraphQL contract, never its internals.',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: '(^apps/api/|^@benefitiq/api)' },
    },
    {
      name: 'api-must-not-import-web',
      severity: 'error',
      from: { path: '^apps/api/' },
      to: { path: '(^apps/web/|^@benefitiq/web)' },
    },
    {
      name: 'web-must-not-import-server-packages',
      severity: 'error',
      from: { path: '^apps/web/', pathNot: '^apps/web/(test|e2e)/' },
      to: { path: '^packages/(database|data-pipeline)/' },
    },
    {
      name: 'api-reaches-data-through-context',
      comment:
        'The runtime entry gives transactions with the context of a principal, never a pool or client.',
      severity: 'error',
      from: { path: '^apps/api/src/' },
      to: { path: '(^packages/database/(?!src/runtime\\.ts$)|/node_modules/(pg|kysely)/)' },
    },
    {
      name: 'packages-must-not-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'domain-stays-pure',
      comment: 'Domain code runs in the browser and on the server, so it depends on nothing else.',
      severity: 'error',
      from: { path: '^packages/domain/src/' },
      to: { pathNot: '^packages/domain/src/' },
    },
    {
      name: 'rules-stay-pure',
      comment: 'Rules run in the browser and on the server, so they reach only domain code.',
      severity: 'error',
      from: { path: '^packages/rules/(src|hash|present)/' },
      to: { pathNot: '^packages/(rules/(src|present)|domain/src)/' },
    },
    {
      name: 'engine-does-not-present',
      severity: 'error',
      from: { path: '^packages/rules/(src|hash)/' },
      to: { path: '^packages/rules/present/' },
    },
    {
      name: 'test-support-only-in-tests',
      severity: 'error',
      from: { path: '/src/', pathNot: '^packages/test-support/' },
      to: { path: '(/testing/|^packages/test-support/)' },
    },
    {
      name: 'no-circular',
      comment:
        'The generated resolver types name the row types of their resolvers, which use the generated types. These imports are types only and disappear at run time.',
      severity: 'error',
      from: {},
      to: {
        circular: true,
        viaOnly: { pathNot: '^apps/api/src/graphql/generated\\.ts$' },
      },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'The exception holds types only, so it has no file to run.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true, pathNot: '^@graphql-typed-document-node/core$' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: '(^|/)(\\.next|dist|coverage|playwright-report|test-results|\\.stryker-tmp)(/|$)|next-env\\.d\\.ts$',
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
