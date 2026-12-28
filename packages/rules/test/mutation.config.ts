import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  // These checks read the source text, which mutation testing rewrites.
  test: { root: '.', exclude: [...configDefaults.exclude, 'test/source.test.ts'] },
});
