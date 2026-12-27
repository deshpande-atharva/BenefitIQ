import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { readCsv } from './csv.ts';

const sliceSchema = z.object({
  planYear: z.number().int(),
  state: z.string().regex(/^[A-Z]{2}$/),
  counties: z.array(z.string().regex(/^\d{5}$/)).min(1),
});

export type Slice = z.infer<typeof sliceSchema>;

export const readSlice = async (path: string): Promise<Slice> =>
  sliceSchema.parse(JSON.parse(await readFile(path, 'utf8')));

export interface PlanSummary {
  planId: string;
  state: string;
  issuerId: string;
  serviceAreaId: string;
  metalLevel: string;
  variants: Set<string>;
  hsaEligible: boolean;
  rows: number;
  rowsWithSbc: number;
}

export interface ServiceArea {
  coversEntireState: boolean;
  counties: Set<string>;
}

/** Individual-market medical plans, keyed by standard component ID. */
export async function readMedicalPlans(path: string): Promise<Map<string, PlanSummary>> {
  const plans = new Map<string, PlanSummary>();
  for await (const { rows } of readCsv(path)) {
    for (const row of rows) {
      if (row.get('MarketCoverage') !== 'Individual' || row.get('DentalOnlyPlan') !== 'No')
        continue;
      const planId = row.get('StandardComponentId');
      const plan = plans.get(planId) ?? {
        planId,
        state: row.get('StateCode'),
        issuerId: row.get('IssuerId'),
        serviceAreaId: row.get('ServiceAreaId'),
        metalLevel: row.get('MetalLevel'),
        variants: new Set<string>(),
        hsaEligible: false,
        rows: 0,
        rowsWithSbc: 0,
      };
      plan.variants.add(row.get('PlanId').slice(-2));
      plan.hsaEligible ||= row.get('IsHSAEligible') === 'Yes';
      plan.rows += 1;
      if (row.get('URLForSummaryofBenefitsCoverage') !== '') plan.rowsWithSbc += 1;
      plans.set(planId, plan);
    }
  }
  return plans;
}

export const serviceAreaKey = (issuerId: string, serviceAreaId: string): string =>
  `${issuerId}/${serviceAreaId}`;

export async function readServiceAreas(path: string): Promise<Map<string, ServiceArea>> {
  const areas = new Map<string, ServiceArea>();
  for await (const { rows } of readCsv(path)) {
    for (const row of rows) {
      if (row.get('MarketCoverage') !== 'Individual' || row.get('DentalOnlyPlan') !== 'No')
        continue;
      const key = serviceAreaKey(row.get('IssuerId'), row.get('ServiceAreaId'));
      const area = areas.get(key) ?? { coversEntireState: false, counties: new Set<string>() };
      area.coversEntireState ||= row.get('CoverEntireState') === 'Yes';
      if (row.get('County') !== '') area.counties.add(row.get('County'));
      areas.set(key, area);
    }
  }
  return areas;
}

export function servesAny(area: ServiceArea | undefined, counties: readonly string[]): boolean {
  return (
    area !== undefined && (area.coversEntireState || counties.some((c) => area.counties.has(c)))
  );
}

export function plansInSlice(
  slice: Slice,
  plans: ReadonlyMap<string, PlanSummary>,
  areas: ReadonlyMap<string, ServiceArea>,
): Set<string> {
  return new Set(
    [...plans.values()]
      .filter(
        (plan) =>
          plan.state === slice.state &&
          servesAny(areas.get(serviceAreaKey(plan.issuerId, plan.serviceAreaId)), slice.counties),
      )
      .map((plan) => plan.planId),
  );
}

/** Variant IDs that have a second in-network tier. */
export async function readTieredVariants(path: string): Promise<Set<string>> {
  const tiered = new Set<string>();
  for await (const { rows } of readCsv(path)) {
    for (const row of rows) {
      if (row.get('MultipleInNetworkTiers') === 'Yes') tiered.add(row.get('PlanId'));
    }
  }
  return tiered;
}
