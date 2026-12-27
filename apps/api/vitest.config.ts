import { defineConfig } from 'vitest/config';

// Vite does not apply Node's "module-sync" condition by default. Without it, source files and
// installed packages load different builds of graphql, which rejects schemas across instances.
const conditions = ['module-sync', 'node', 'development'];

export default defineConfig({
  ssr: { resolve: { conditions, externalConditions: conditions } },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/unit/**/*.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
