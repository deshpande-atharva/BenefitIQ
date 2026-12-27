import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { acquire } from './acquire.ts';
import { loadDataPaths } from './config.ts';
import { writeFileAtomically } from './manifest.ts';
import { planYear, sourceNames, type SourceName } from './sources.ts';

const repository = resolve(import.meta.dirname, '../../..');
const log = (message: string) => {
  console.log(message);
};

const started = performance.now();
const { positionals } = parseArgs({ allowPositionals: true });
const [command, ...rest] = positionals;

function selectedNames(): SourceName[] {
  const unknown = rest.find((name) => !sourceNames.includes(name as SourceName));
  if (unknown) throw new Error(`Unknown source ${unknown}; expected ${sourceNames.join(', ')}`);
  return rest.length > 0 ? (rest as SourceName[]) : sourceNames;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const seconds = () => ((performance.now() - started) / 1000).toFixed(1);
const peakMiB = () => (process.resourceUsage().maxRSS / 1024).toFixed(0);

const commands: Record<string, () => Promise<void>> = {
  fetch: async () => {
    const { raw } = loadDataPaths(process.env);
    const { manifest } = await acquire({ directory: raw, names: selectedNames(), log });
    const copy = resolve(repository, `docs/data/manifest-${String(planYear)}.json`);
    await mkdir(dirname(copy), { recursive: true });
    await writeFileAtomically(copy, json(manifest));
  },
};

try {
  const run = commands[command ?? ''];
  if (!run) throw new Error(`Expected one of: ${Object.keys(commands).join(', ')}`);
  await run();
} catch (error) {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exitCode = 1;
}
log(`${command ?? ''}: ${seconds()} s, peak RSS ${peakMiB()} MiB`);
