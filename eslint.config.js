import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.stryker-tmp/**',
      '**/next-env.d.ts',
      'apps/api/src/graphql/generated.ts',
      'apps/web/graphql/generated/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin, 'react-hooks': reactHooks },
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    files: [
      'apps/*/{src,server,app}/**/*.{ts,tsx}',
      'packages/{database,data-pipeline}/src/**/*.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...['TemplateElement[value.raw', 'Literal[value'].map((node) => ({
          selector: `${node}=/set_config\\([^)]*,\\s*false\\s*\\)|^\\s*SET\\s+(?!LOCAL\\b)/i]`,
          message: 'Settings must end with the transaction. A pooled connection would keep them.',
        })),
      ],
    },
  },
  {
    files: ['packages/rules/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['parseFloat', 'Date', 'performance', 'crypto', 'fetch', 'process', 'globalThis'].map(
          (name) => ({ name, message: 'Rules use exact arithmetic and explicit inputs only.' }),
        ),
      ],
      'no-restricted-properties': [
        'error',
        ...['round', 'random', 'trunc', 'floor', 'ceil', 'fround'].map((property) => ({
          object: 'Math',
          property,
          message: 'Round through a declared RoundingRule. Rules never use randomness.',
        })),
        { object: 'Number', property: 'parseFloat', message: 'Parse amounts exactly.' },
        { property: 'toFixed', message: 'Format amounts from integer cents.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='Number']",
          message: 'Amounts stay in bigint. Number() would lose precision.',
        },
      ],
    },
  },
  {
    files: ['tools/**/*.js'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly' } },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { module: 'writable' } },
  },
  prettier,
);
