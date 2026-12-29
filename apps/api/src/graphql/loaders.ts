import {
  hasTenant,
  readPublishedPolicy,
  readWorksites,
  toEmployerRecord,
  type Principal,
  type RuntimeDatabase,
  type ScopedDatabase,
} from '@benefitiq/database/runtime';
import DataLoader from 'dataloader';
import { selectEmployees } from './employees.ts';

/**
 * Reads shared by the fields of one request. Each is made once, however many fields need it. They
 * hold rows of one principal, so they never outlive the request.
 */
export function createLoaders(database: RuntimeDatabase, principal: Principal | null) {
  const inTenant = <T>(read: (trx: ScopedDatabase) => Promise<T>): Promise<T> => {
    if (!principal || !hasTenant(principal)) throw new Error('An access rule is missing');
    return database.withTenant(principal, read);
  };
  const once = <T>(read: () => Promise<T>) => {
    let started: Promise<T> | undefined;
    return () => (started ??= read());
  };

  const employees = new DataLoader((ids: readonly string[]) =>
    inTenant(async (trx) => {
      const rows = await selectEmployees(trx)
        .where('id', 'in', [...ids])
        .execute();
      const found = new Map(rows.map((row) => [row.id, row]));
      return ids.map((id) => found.get(id) ?? null);
    }),
  );

  return {
    employees,
    workforce: once(async () => {
      const rows = await inTenant((trx) => selectEmployees(trx).execute());
      for (const row of rows) employees.prime(row.id, row);
      return { rows, records: rows.map(toEmployerRecord) };
    }),
    worksites: once(() => inTenant(readWorksites)),
    policies: new DataLoader((planYears: readonly number[]) =>
      inTenant((trx) => Promise.all(planYears.map((year) => readPublishedPolicy(trx, year)))),
    ),
    snapshots: new DataLoader(
      (keys: readonly { planYear: number; countyFips: string }[]) =>
        Promise.all(
          keys.map(({ planYear, countyFips }) => database.plans.snapshot(planYear, countyFips)),
        ),
      { cacheKeyFn: ({ planYear, countyFips }) => `${String(planYear)} ${countyFips}` },
    ),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;
