import { readFile, writeFile } from 'node:fs/promises';
import { generate } from '@graphql-codegen/cli';
import { format, resolveConfig } from 'prettier';

const schema = 'apps/api/schema/*.graphql';
const client = 'apps/web/graphql/generated/';
const manifest = 'apps/api/schema/trusted-operations.json';
const common = {
  enumsAsTypes: true,
  useTypeImports: true,
  strictScalars: true,
  scalars: { Cents: 'string', Date: 'string' },
};

const generated = await generate(
  {
    schema,
    silent: true,
    generates: {
      'apps/api/src/graphql/generated.ts': {
        plugins: ['typescript', 'typescript-resolvers'],
        config: {
          ...common,
          contextType: './context.ts#RequestContext',
          mappers: {
            ClassViolation: './employer-results.ts#ViolationSource',
            Employee: './employees.ts#EmployeeRow',
            SafeHarborRow: './employer-results.ts#SafeHarborRowSource',
          },
          directiveContextTypes: [],
          // The server fills in the defaults of the schema before a resolver runs.
          avoidOptionals: { defaultValue: true },
          immutableTypes: true,
          resolversNonOptionalTypename: false,
        },
      },
      [client]: {
        documents: 'apps/web/graphql/*.graphql',
        preset: 'client',
        presetConfig: {
          fragmentMasking: false,
          persistedDocuments: { hashAlgorithm: 'sha256' },
        },
        config: { ...common, documentMode: 'string' },
      },
    },
  },
  false,
);

/** The API accepts only the operations in the manifest, so the file is written on its side. */
const files = new Map();
for (const { filename, content } of generated) {
  const name = filename.replaceAll('\\', '/');
  if (name.endsWith('persisted-documents.json')) files.set(manifest, content);
  else if (name.endsWith('generated.ts') || name.endsWith('/graphql.ts')) files.set(name, content);
}

const check = process.argv.includes('--check');
const stale = [];
for (const [name, content] of files) {
  const text = await format(content, { ...(await resolveConfig(name)), filepath: name });
  const current = await readFile(name, 'utf8').catch(() => null);
  if (current?.replaceAll('\r\n', '\n') === text) continue;
  stale.push(name);
  if (!check) await writeFile(name, text);
}
if (check && stale.length > 0) {
  console.error(`Out of date, run "pnpm codegen":\n  ${stale.join('\n  ')}`);
  process.exitCode = 1;
} else
  console.log(check ? 'Generated files are current' : `Wrote ${stale.join(', ') || 'nothing'}`);
