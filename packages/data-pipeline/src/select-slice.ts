import { serviceAreaKey, type PlanSummary, type ServiceArea } from './slice.ts';

export const criteria = {
  issuers: 'At least 3 issuers',
  metals:
    'Bronze, silver, gold, platinum and catastrophic plans, and all three silver CSR variants',
  hsa: 'HSA-eligible plans',
  unsupported: 'At least one plan with unsupported cost sharing',
  ratingAreas: 'At least 2 rating areas in 2-4 adjacent counties',
  sbc: 'SBC URLs for most plan variants',
  size: '30-80 plans',
} as const;

export type Criterion = keyof typeof criteria;

export interface Candidate {
  state: string;
  counties: string[];
  met: Criterion[];
  missed: Criterion[];
  issuers: number;
  metals: string[];
  csrPlans: number;
  hsaPlans: number;
  unsupportedPlans: number;
  ratingAreas: number[];
  sbcShare: number;
  plans: number;
}

const metalGroups = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Catastrophic'];
const metalGroup = (level: string) => (level === 'Expanded Bronze' ? 'Bronze' : level);

function* connectedGroups(
  counties: readonly string[],
  neighbours: ReadonlyMap<string, ReadonlySet<string>>,
): Generator<string[]> {
  const allowed = new Set(counties);
  let current = new Map(counties.map((county) => [county, [county]]));
  for (let size = 2; size <= 4; size += 1) {
    const next = new Map<string, string[]>();
    for (const group of current.values()) {
      for (const member of group) {
        for (const neighbour of neighbours.get(member) ?? []) {
          if (!allowed.has(neighbour) || group.includes(neighbour)) continue;
          const larger = [...group, neighbour].sort();
          next.set(larger.join(), larger);
        }
      }
    }
    yield* next.values();
    current = next;
  }
}

/** Orders candidates by criteria met, then issuers, rating areas, fewer counties and lowest FIPS. */
export function compareCandidates(a: Candidate, b: Candidate): number {
  return (
    b.met.length - a.met.length ||
    b.issuers - a.issuers ||
    b.ratingAreas.length - a.ratingAreas.length ||
    a.counties.length - b.counties.length ||
    a.counties.join().localeCompare(b.counties.join())
  );
}

export function bestCandidate(input: {
  state: string;
  plans: readonly PlanSummary[];
  areas: ReadonlyMap<string, ServiceArea>;
  unsupportedPlans: ReadonlySet<string>;
  ratingAreaByCounty: ReadonlyMap<string, number>;
  neighbours: ReadonlyMap<string, ReadonlySet<string>>;
}): Candidate | undefined {
  const { state, plans, areas, unsupportedPlans, ratingAreaByCounty, neighbours } = input;
  const counties = [...ratingAreaByCounty.keys()];
  const plansByCounty = new Map(counties.map((county) => [county, new Set<number>()]));
  plans.forEach((plan, index) => {
    const area = areas.get(serviceAreaKey(plan.issuerId, plan.serviceAreaId));
    const served = area?.coversEntireState ? counties : (area?.counties ?? []);
    for (const county of served) plansByCounty.get(county)?.add(index);
  });

  const summaries = new Map<
    string,
    Omit<Candidate, 'counties' | 'ratingAreas' | 'met' | 'missed'>
  >();
  let best: Candidate | undefined;
  for (const group of connectedGroups(counties, neighbours)) {
    const members = new Set<number>();
    for (const county of group)
      for (const index of plansByCounty.get(county) ?? []) members.add(index);
    const key = [...members].sort((a, b) => a - b).join();
    let summary = summaries.get(key);
    if (!summary) {
      const chosen = [...members].flatMap((index) => plans[index] ?? []);
      const rows = chosen.reduce((sum, plan) => sum + plan.rows, 0);
      summary = {
        state,
        issuers: new Set(chosen.map((plan) => plan.issuerId)).size,
        metals: metalGroups.filter((metal) =>
          chosen.some((plan) => metalGroup(plan.metalLevel) === metal),
        ),
        csrPlans: chosen.filter((plan) => ['04', '05', '06'].every((v) => plan.variants.has(v)))
          .length,
        hsaPlans: chosen.filter((plan) => plan.hsaEligible).length,
        unsupportedPlans: chosen.filter((plan) => unsupportedPlans.has(plan.planId)).length,
        sbcShare: rows === 0 ? 0 : chosen.reduce((sum, plan) => sum + plan.rowsWithSbc, 0) / rows,
        plans: chosen.length,
      };
      summaries.set(key, summary);
    }
    const ratingAreas = [
      ...new Set(group.flatMap((county) => ratingAreaByCounty.get(county) ?? [])),
    ].sort((a, b) => a - b);
    const checks: Record<Criterion, boolean> = {
      issuers: summary.issuers >= 3,
      metals: summary.metals.length === metalGroups.length && summary.csrPlans > 0,
      hsa: summary.hsaPlans > 0,
      unsupported: summary.unsupportedPlans > 0,
      ratingAreas: ratingAreas.length >= 2,
      sbc: summary.sbcShare > 0.5,
      size: summary.plans >= 30 && summary.plans <= 80,
    };
    const names = Object.keys(checks) as Criterion[];
    const candidate: Candidate = {
      ...summary,
      counties: group,
      ratingAreas,
      met: names.filter((name) => checks[name]),
      missed: names.filter((name) => !checks[name]),
    };
    if (!best || compareCandidates(candidate, best) < 0) best = candidate;
  }
  return best;
}
