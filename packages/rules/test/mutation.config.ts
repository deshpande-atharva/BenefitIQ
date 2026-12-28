import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: '.',
    // These checks read the source text, which mutation testing rewrites.
    exclude: [...configDefaults.exclude, 'test/source.test.ts'],
    // A slow machine must not turn a time limit into a detected mutant.
    testTimeout: 60_000,
  },
});
