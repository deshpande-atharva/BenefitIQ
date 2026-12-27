import type { Scenario } from '../types.ts';
import { coverageExamples } from './coverage-examples.ts';
import { profiles } from './profiles.ts';

/** Published versions never change. An edit adds a new version, and tests pin each one's hash. */
export const scenarioLibrary: readonly Scenario[] = [...coverageExamples, ...profiles];

/** The newest version unless one is named. */
export function findScenario(id: string, version?: number): Scenario | undefined {
  return scenarioLibrary
    .filter((scenario) => scenario.id === id && (version ?? scenario.version) === scenario.version)
    .toSorted((a, b) => b.version - a.version)[0];
}
