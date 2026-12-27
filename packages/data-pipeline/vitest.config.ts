import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'] } },
      {
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
      // Needs the downloaded source files, so it runs through `pnpm test:data` only.
      { test: { name: 'data', include: ['test/data/**/*.test.ts'], testTimeout: 60_000 } },
    ],
  },
});
