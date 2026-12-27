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
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: '(^|/)(\\.next|dist|coverage|playwright-report|test-results)(/|$)|next-env\\.d\\.ts$',
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
