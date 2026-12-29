import type { OfficialLcspTable, PlanSnapshot } from '@benefitiq/rules';
import type { Kysely } from 'kysely';
import { readLcspTables } from './lcsp-tables.ts';
import { readPlanSnapshot } from './plan-snapshot.ts';
import type { Database } from './pools.ts';

/** Public data, the same for every tenant. */
export interface PlanData {
  /** Plans of the newest published dataset version for the year. Null when none covers the county. */
  snapshot(planYear: number, countyFips: string): Promise<PlanSnapshot | null>;
  lcspTables(countyFips: readonly string[]): Promise<OfficialLcspTable[]>;
}

/** A snapshot takes a few megabytes. */
const snapshotsKept = 8;

/** Keeps the latest snapshots in memory, which is safe because published versions never change. */
export function createPlanData(db: Kysely<Database>): PlanData {
  const kept = new Map<string, Promise<PlanSnapshot>>();
  return {
    async snapshot(planYear, countyFips) {
      const version = await db
        .selectFrom('plan.published_dataset_version as v')
        .innerJoin('plan.published_county_rating_area as c', (join) =>
          join.onRef('c.dataset_version_id', '=', 'v.dataset_version_id'),
        )
        .select('v.dataset_version_id as id')
        .where('v.plan_year', '=', planYear)
        .where('c.county_fips', '=', countyFips)
        .orderBy('v.dataset_version_id', 'desc')
        .executeTakeFirst();
      if (!version) return null;
      const key = `${version.id} ${countyFips}`;
      const found = kept.get(key) ?? readPlanSnapshot(db, version.id, countyFips);
      // Moves the entry to the end, so the one used longest ago is first.
      kept.delete(key);
      kept.set(key, found);
      found.catch(() => kept.delete(key));
      for (const oldest of [...kept.keys()].slice(0, -snapshotsKept)) kept.delete(oldest);
      return found;
    },
    lcspTables: (countyFips) => readLcspTables(db, countyFips),
  };
}
