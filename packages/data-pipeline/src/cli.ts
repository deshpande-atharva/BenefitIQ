import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { acquire, verifyContent } from './acquire.ts';
import { createImporterPool, loadImporterConfig } from '@benefitiq/database';
import { loadDataPaths } from './config.ts';
import { costSharingEntries } from './cost-sharing-rows.ts';
import { readCsv } from './csv.ts';
import { loadSlice } from './load-slice.ts';
import { readManifest, writeFileAtomically } from './manifest.ts';
import { profileFile, type Dictionary, type ProfileContext } from './profile.ts';
import { renderReport, type StoredProfile } from './profile-report.ts';
import {
  fetchReference,
  readRatingAreaFile,
  readReference,
  writeRatingAreas,
} from './reference.ts';
import { bestCandidate, compareCandidates, criteria, type Candidate } from './select-slice.ts';
import {
  plansInSlice,
  readMedicalPlans,
  readServiceAreas,
  readSlice,
  readTieredVariants,
} from './slice.ts';
import { planYear, sourceFiles, sourceNames, type SourceName } from './sources.ts';

const repository = resolve(import.meta.dirname, '../../..');
const referenceDirectory = resolve(import.meta.dirname, '../reference');
const slicePath = resolve(import.meta.dirname, `../slices/slice-${String(planYear)}.json`);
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

const rawPath = (name: SourceName) => join(loadDataPaths(process.env).raw, sourceFiles[name].csv);

async function profile(): Promise<void> {
  const { raw, profile: directory } = loadDataPaths(process.env);
  await mkdir(directory, { recursive: true });
  const manifest = await readManifest(join(raw, 'manifest.json'));
  const dictionaries = JSON.parse(
    await readFile(join(referenceDirectory, `data-dictionary-${String(planYear)}.json`), 'utf8'),
  ) as Record<SourceName, Dictionary>;
  const plans = await readMedicalPlans(rawPath('planAttributes'));
  const context: ProfileContext = {
    tiered: await readTieredVariants(rawPath('planAttributes')),
    medicalPlans: new Set(plans.keys()),
    slicePlans: plansInSlice(
      await readSlice(slicePath),
      plans,
      await readServiceAreas(rawPath('serviceAreas')),
    ),
  };
  for (const name of selectedNames()) {
    const file = manifest?.files.find((entry) => entry.name === name);
    if (!file) throw new Error(`${name} is not in the manifest; run data:fetch`);
    const path = await verifyContent(raw, file);
    const result = await profileFile(name, path, dictionaries[name], context);
    const run = { contentSha256: file.contentSha256, seconds: seconds(), peakRssMiB: peakMiB() };
    await writeFileAtomically(join(directory, `${name}.json`), json({ ...result, run }));
    log(`${name}: ${String(result.rows)} rows, ${String(result.malformedRows)} malformed`);
  }
}

async function selectSlice(): Promise<void> {
  const paths = loadDataPaths(process.env);
  const reference = await readReference(paths.reference);
  const plans = await readMedicalPlans(rawPath('planAttributes'));
  const areas = await readServiceAreas(rawPath('serviceAreas'));
  const tiered = await readTieredVariants(rawPath('planAttributes'));
  const unsupportedPlans = new Set<string>();
  for await (const { rows } of readCsv(rawPath('benefits'))) {
    for (const row of rows) {
      const plan = row.get('StandardComponentId');
      if (!plans.has(plan) || unsupportedPlans.has(plan)) continue;
      const entries = costSharingEntries(row, tiered.has(row.get('PlanId')));
      if (entries.some(({ result }) => result.status === 'unsupported')) unsupportedPlans.add(plan);
    }
  }
  const candidates = [...reference.states]
    .flatMap(
      ([state, match]) =>
        bestCandidate({
          state,
          plans: [...plans.values()].filter((plan) => plan.state === state),
          areas,
          unsupportedPlans,
          ratingAreaByCounty: new Map(match.rows.map((row) => [row.countyFips, row.ratingArea])),
          neighbours: reference.neighbours,
        }) ?? [],
    )
    .sort((a, b) => compareCandidates(a, b) || a.state.localeCompare(b.state));
  await mkdir(paths.profile, { recursive: true });
  await writeFileAtomically(
    join(paths.profile, 'slice-candidates.json'),
    json({ criteria, candidates }),
  );
  for (const c of candidates) {
    log(
      [
        c.state,
        `${String(c.met.length)}/7`,
        `missed=${c.missed.join('+') || '-'}`,
        `issuers=${String(c.issuers)}`,
        `plans=${String(c.plans)}`,
        `metals=${c.metals.join('/')}`,
        `csr=${String(c.csrPlans)}`,
        `hsa=${String(c.hsaPlans)}`,
        `unsupported=${String(c.unsupportedPlans)}`,
        `areas=${c.ratingAreas.join('/')}`,
        `sbc=${(c.sbcShare * 100).toFixed(1)}%`,
        `counties=${c.counties.join('/')}`,
      ].join('  '),
    );
  }
  const [chosen] = candidates;
  if (!chosen) throw new Error('No candidate slice was found');
  await writeRatingAreas(referenceDirectory, planYear, chosen.state, reference);
  await writeFileAtomically(
    slicePath,
    json({ planYear, state: chosen.state, counties: chosen.counties }),
  );
}

async function report(): Promise<void> {
  const paths = loadDataPaths(process.env);
  const readJson = async (name: string): Promise<unknown> =>
    JSON.parse(await readFile(join(paths.profile, `${name}.json`), 'utf8'));
  const manifest = await readManifest(join(paths.raw, 'manifest.json'));
  const profiles = {} as Record<SourceName, StoredProfile>;
  for (const name of sourceNames) {
    profiles[name] = (await readJson(name)) as StoredProfile;
    const file = manifest?.files.find((entry) => entry.name === name);
    if (profiles[name].run.contentSha256 !== file?.contentSha256) {
      throw new Error(`The ${name} profile is out of date; run data:profile`);
    }
  }
  const { candidates } = (await readJson('slice-candidates')) as { candidates: Candidate[] };
  const markdown = renderReport({
    profiles,
    candidates,
    reference: await readReference(paths.reference),
    slice: await readSlice(slicePath),
  });
  const target = resolve(repository, `docs/data/PY${String(planYear)}_PROFILE.md`);
  await writeFileAtomically(target, markdown);
}

async function load(): Promise<void> {
  const { raw } = loadDataPaths(process.env);
  const slice = await readSlice(slicePath);
  const manifest = await readManifest(join(raw, 'manifest.json'));
  if (!manifest) throw new Error('No manifest was found; run data:fetch');
  const ratingAreas = await readRatingAreaFile(referenceDirectory, planYear, slice.state);
  const pool = createImporterPool(loadImporterConfig(process.env));
  try {
    const result = await loadSlice({ pool, slice, manifest, rawDirectory: raw, ratingAreas, log });
    log(`run ${result.runId}, dataset version ${result.versionId}: ${result.status.toLowerCase()}`);
    if (result.status === 'UNCHANGED') return;
    console.table(result.reconciliation);
    console.table(result.validations);
    if (result.status === 'VALIDATION_FAILED') process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

const commands: Record<string, () => Promise<void>> = {
  fetch: async () => {
    const { raw } = loadDataPaths(process.env);
    const { manifest } = await acquire({ directory: raw, names: selectedNames(), log });
    const copy = resolve(repository, `docs/data/manifest-${String(planYear)}.json`);
    await mkdir(dirname(copy), { recursive: true });
    await writeFileAtomically(copy, json(manifest));
  },
  reference: async () => {
    const states = new Set<string>();
    for await (const { rows } of readCsv(rawPath('serviceAreas'))) {
      for (const row of rows) states.add(row.get('StateCode'));
    }
    const { reference } = loadDataPaths(process.env);
    await fetchReference(reference, [...states].sort(), log);
    for (const [state, match] of (await readReference(reference)).states) {
      log(
        `${state}: ${String(match.rows.length)} counties, ${String(match.problems.length)} problems`,
      );
    }
  },
  profile,
  'select-slice': selectSlice,
  'load-slice': load,
  report,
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
