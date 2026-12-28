import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assumptions } from '../src/index.ts';

const sourceDirectory = new URL('../src/', import.meta.url);
const sources = readdirSync(sourceDirectory, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts'))
  .map((name) => ({
    name,
    text: readFileSync(new URL(name.replaceAll('\\', '/'), sourceDirectory), 'utf8'),
  }));

describe('purity', () => {
  it('imports only its own files and the domain package', () => {
    expect(sources.length).toBeGreaterThan(10);
    for (const { name, text } of sources) {
      for (const [, specifier = ''] of text.matchAll(/(?:from|import\()\s*'([^']+)'/g))
        expect(
          specifier.startsWith('.') || specifier === '@benefitiq/domain',
          `${name}: ${specifier}`,
        ).toBe(true);
    }
  });

  it('never reads a clock, randomness, the environment or a float parser', () => {
    const banned =
      /\b(?:Date|performance|crypto|process|globalThis|parseFloat|toFixed)\b(?!')|Math\.(?:random|round)|\bNumber\(/;
    for (const { name, text } of sources) {
      const code = text.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*|'(?:[^'\\]|\\.)*'/g, '');
      expect(banned.exec(code)?.[0], name).toBeUndefined();
    }
  });
});

it('declares nothing that scores, blends or recommends plans', () => {
  const banned = /best|score|recommend|weight|overall|winner|blend|suggest|average/i;
  const declared = sources.flatMap(({ text }) =>
    [...text.matchAll(/export (?:const|function|interface|type) (\w+)/g)].map(([, name]) => name),
  );
  expect(declared.filter((name) => banned.test(name ?? ''))).toEqual([]);
});

it('has a written derivation for every golden case, and the reverse', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const tested = [...read('golden.test.ts').matchAll(/golden\(\s*'(G\d+)'/g)].map(([, id]) => id);
  const derived = [...read('../../../docs/rules/GOLDEN_CASES.md').matchAll(/^### (G\d+) /gm)].map(
    ([, id]) => id,
  );
  expect(tested.length).toBeGreaterThanOrEqual(25);
  expect(new Set(tested).size).toBe(tested.length);
  expect(derived.toSorted()).toEqual(tested.toSorted());
});

it('documents every assumption in the words that the code uses', () => {
  const url = new URL('../../../docs/rules/COST_SHARING_SEMANTICS.md', import.meta.url);
  const documented = readFileSync(url, 'utf8')
    .split('\n')
    .filter((line) => /^\| `[A-Z_]+` +\|/.test(line))
    .map((line) =>
      line
        .split('|')
        .slice(1, 4)
        .map((cell) => cell.trim()),
    );
  expect(documented).toEqual(
    Object.entries(assumptions).map(([id, { statement, basis }]) => [
      `\`${id}\``,
      statement,
      basis,
    ]),
  );
});
