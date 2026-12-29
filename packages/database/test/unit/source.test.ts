import { readdir, readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

const root = new URL('../../../../', import.meta.url);

/** Shipped code only. Tests set context by hand to attack it. */
async function shippedFiles(): Promise<string[]> {
  const found = await Promise.all(
    ['apps/api/src', 'apps/web', 'packages/database/src', 'packages/data-pipeline/src'].map(
      async (directory) =>
        (await readdir(new URL(`${directory}/`, root), { recursive: true, withFileTypes: true }))
          .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
          .map((entry) => `${entry.parentPath.replaceAll('\\', '/')}/${entry.name}`)
          .filter((path) => !/\/(node_modules|\.next|test|e2e)\//.test(path)),
    ),
  );
  return found.flat();
}

/** Settings that would outlive a transaction and reach the next user of a pooled connection. */
export function sessionSettings(source: string): string[] {
  const calls = [...source.matchAll(/set_config\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/gi)]
    .map((match) => match[1] ?? '')
    .filter((parts) => !/,\s*true\s*$/.test(parts));
  const statements = [
    ...source.matchAll(
      /(?:^|[`'";])\s*SET\s+(?!LOCAL\b|TRANSACTION\b)(?:SESSION\s+)?[a-z_.]+\s*(?:=|TO\b)/gim,
    ),
  ].map((match) => match[0].trim());
  return [...calls, ...statements];
}

it('finds settings that last longer than a transaction', () => {
  expect(sessionSettings("SELECT set_config('app.user_id', $1, false)")).toHaveLength(1);
  expect(sessionSettings("SELECT set_config('app.user_id', $1)")).toHaveLength(1);
  expect(sessionSettings("query('SET app.tenant_id = 1')")).toHaveLength(1);
  expect(sessionSettings('`SET SESSION app.tenant_id TO 1`')).toHaveLength(1);
  expect(sessionSettings("query('SET LOCAL app.tenant_id = 1')")).toEqual([]);
  expect(sessionSettings("SELECT set_config('a', $1, true), set_config('b', $2, true)")).toEqual(
    [],
  );
});

it('ships none of them', async () => {
  const files = await shippedFiles();
  expect(files.some((path) => path.endsWith('/tenant-context.ts'))).toBe(true);
  for (const path of files)
    expect([path, sessionSettings(await readFile(path, 'utf8'))]).toEqual([path, []]);
});
