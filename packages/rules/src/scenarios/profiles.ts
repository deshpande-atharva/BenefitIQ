import { cents } from '../numeric.ts';
import type { ServiceCategory } from '../services.ts';
import type { Provenance, Scenario } from '../types.ts';

const label = 'Synthetic BenefitIQ assumption';

interface Item {
  readonly service: ServiceCategory;
  readonly units?: number;
  /** For all units together. */
  readonly amount: bigint;
  readonly provenance: Provenance;
  readonly encounterId?: string;
}

const diabetesGuide = 'CMS Managing Type 2 Diabetes Guide (June 7, 2023), Table 2';
const fractureGuide = 'CMS Simple Fracture Guide (June 7, 2023), Table 2';
const sourced = (reference: string): Provenance => ({ kind: 'SOURCED', reference });
const assumed = (reference: string): Provenance => ({ kind: 'ASSUMPTION', reference });
const roundFigure = assumed('Round figure chosen by BenefitIQ. No price source was consulted.');

const primaryCare = { amount: 12_170n, provenance: sourced(`${diabetesGuide}, workbook row 24`) };
const specialist = { amount: 12_751n, provenance: sourced(`${fractureGuide}, workbook row 14`) };
const laboratory = { amount: 2_963n, provenance: sourced(`${diabetesGuide}, workbook row 19`) };
const vaccine = { amount: 2_102n, provenance: sourced(`${diabetesGuide}, workbook row 85`) };
const therapy = { amount: 8_253n, provenance: sourced(`${fractureGuide}, workbook row 21`) };
const generic = { amount: 966n, provenance: sourced(`${diabetesGuide}, workbook row 17`) };

const repeat = (
  service: ServiceCategory,
  units: number,
  { amount, provenance }: { amount: bigint; provenance: Provenance },
): Item => ({ service, units, amount: amount * BigInt(units), provenance });

function profile(id: string, title: string, items: readonly Item[]): Scenario {
  return {
    id,
    version: 1,
    title,
    label,
    source:
      'Services were chosen by BenefitIQ to represent a pattern of use. They are not a forecast for any person.',
    events: items.map(({ amount, units = 1, ...item }, index) => ({
      ...item,
      id: `item-${String(index + 1)}`,
      order: index + 1,
      units,
      allowedAmount: cents(amount),
      network: 'IN_TIER_1',
    })),
  };
}

export const profiles: readonly Scenario[] = [
  profile('no-use', 'No care', []),
  profile('low-use', 'Low use', [
    repeat('PREVENTIVE_CARE', 1, vaccine),
    repeat('PRIMARY_CARE_VISIT', 1, primaryCare),
    repeat('LABORATORY', 1, laboratory),
    repeat('GENERIC_DRUG', 1, generic),
  ]),
  profile('expected-recurring', 'Regular care for an ongoing condition', [
    repeat('PRIMARY_CARE_VISIT', 4, primaryCare),
    repeat('LABORATORY', 4, laboratory),
    repeat('SPECIALIST_VISIT', 2, specialist),
    repeat('GENERIC_DRUG', 12, generic),
    repeat('PREFERRED_BRAND_DRUG', 12, { amount: 30_000n, provenance: roundFigure }),
  ]),
  profile('planned-procedure', 'Planned outpatient surgery', [
    repeat('SPECIALIST_VISIT', 1, specialist),
    repeat('ADVANCED_IMAGING', 1, { amount: 120_000n, provenance: roundFigure }),
    {
      service: 'OUTPATIENT_FACILITY',
      amount: 600_000n,
      provenance: roundFigure,
      encounterId: 'surgery',
    },
    {
      service: 'OUTPATIENT_SURGEON',
      amount: 180_000n,
      provenance: roundFigure,
      encounterId: 'surgery',
    },
    repeat('GENERIC_DRUG', 1, generic),
    repeat('SPECIALIST_VISIT', 1, specialist),
    repeat('PHYSICAL_THERAPY', 6, therapy),
  ]),
  profile('high-use', 'Hospital stay and specialty medicine', [
    repeat('PRIMARY_CARE_VISIT', 4, primaryCare),
    {
      service: 'EMERGENCY_ROOM',
      amount: 250_000n,
      provenance: roundFigure,
      encounterId: 'emergency',
    },
    {
      service: 'INPATIENT_STAY',
      units: 5,
      amount: 3_000_000n,
      provenance: roundFigure,
      encounterId: 'stay',
    },
    {
      service: 'INPATIENT_PHYSICIAN',
      amount: 500_000n,
      provenance: roundFigure,
      encounterId: 'stay',
    },
    repeat('SPECIALIST_VISIT', 8, specialist),
    repeat('ADVANCED_IMAGING', 2, { amount: 120_000n, provenance: roundFigure }),
    repeat('LABORATORY', 6, laboratory),
    repeat('SPECIALTY_DRUG', 12, { amount: 250_000n, provenance: roundFigure }),
  ]),
];
