/** Raise this when any entry changes. Results record it. */
export const mappingVersion = '2027.1';

export type ServiceUnit = 'VISIT' | 'DAY' | 'FILL' | 'ITEM' | 'SERVICE';

export interface ServiceMapping {
  /** The benefit name in the plan files. Null when plans do not cover the category at all. */
  readonly benefit: string | null;
  readonly unit: ServiceUnit;
  readonly scope: 'MEDICAL' | 'DRUG';
  readonly source: string;
}

const sbcTable = 'CMS PY2025 template instructions, section 4.11.2, SBC mapping table';
const calculator = 'CMS Coverage Example Calculator Instructions, page 2';
const sameName = 'ASSUMPTION: the plan file benefit with the matching name';

const medical = (benefit: string, unit: ServiceUnit, source: string): ServiceMapping => ({
  benefit,
  unit,
  scope: 'MEDICAL',
  source,
});
const drug = (benefit: string, source: string): ServiceMapping => ({
  benefit,
  unit: 'FILL',
  scope: 'DRUG',
  source,
});

export const emergencyRoomBenefit = 'Emergency Room Services';
export const ambulanceBenefit = 'Emergency Transportation/Ambulance';
export const primaryCareBenefit = 'Primary Care Visit to Treat an Injury or Illness';
export const specialtyDrugBenefit = 'Specialty Drugs';

const rehabilitation = 'Outpatient Rehabilitation Services';
const maternityStay = 'Delivery and All Inpatient Services for Maternity Care';

export const serviceMappings = {
  PRIMARY_CARE_VISIT: medical(primaryCareBenefit, 'VISIT', sbcTable),
  SPECIALIST_VISIT: medical('Specialist Visit', 'VISIT', sbcTable),
  PREVENTIVE_CARE: medical('Preventive Care/Screening/Immunization', 'SERVICE', sbcTable),
  LABORATORY: medical('Laboratory Outpatient and Professional Services', 'SERVICE', sameName),
  XRAY: medical('X-rays and Diagnostic Imaging', 'SERVICE', sbcTable),
  ADVANCED_IMAGING: medical('Imaging (CT/PET Scans, MRIs)', 'SERVICE', sbcTable),
  EMERGENCY_ROOM: medical(emergencyRoomBenefit, 'VISIT', sbcTable),
  AMBULANCE: medical(ambulanceBenefit, 'SERVICE', sbcTable),
  URGENT_CARE: medical('Urgent Care Centers or Facilities', 'VISIT', sbcTable),
  OUTPATIENT_FACILITY: medical(
    'Outpatient Facility Fee (e.g., Ambulatory Surgery Center)',
    'VISIT',
    sbcTable,
  ),
  OUTPATIENT_SURGEON: medical('Outpatient Surgery Physician/Surgical Services', 'VISIT', sbcTable),
  INPATIENT_STAY: medical('Inpatient Hospital Services (e.g., Hospital Stay)', 'DAY', sbcTable),
  INPATIENT_PHYSICIAN: medical('Inpatient Physician and Surgical Services', 'SERVICE', sbcTable),
  MATERNITY_PROFESSIONAL: medical(
    'Prenatal and Postnatal Care',
    'SERVICE',
    `ASSUMPTION: the bundled obstetric fee uses the office-visit benefit. ${sbcTable} maps maternity office visits to it and lists no benefit for delivery professional services`,
  ),
  MATERNITY_STAY: medical(maternityStay, 'DAY', sbcTable),
  PHYSICAL_THERAPY: medical(rehabilitation, 'VISIT', sbcTable),
  DURABLE_MEDICAL_EQUIPMENT: medical('Durable Medical Equipment', 'ITEM', sbcTable),
  DIABETES_SUPPLIES: medical(
    'Durable Medical Equipment',
    'ITEM',
    `${calculator}: diabetes equipment and supplies are treated as durable medical equipment`,
  ),
  DIABETES_EDUCATION: medical('Diabetes Education', 'VISIT', sameName),
  MENTAL_HEALTH_VISIT: medical('Mental/Behavioral Health Outpatient Services', 'VISIT', sbcTable),
  GENERIC_DRUG: drug('Generic Drugs', sbcTable),
  INSULIN: drug(
    'Generic Drugs',
    `${calculator}: all covered prescriptions use generic cost sharing`,
  ),
  PREFERRED_BRAND_DRUG: drug('Preferred Brand Drugs', sbcTable),
  NON_PREFERRED_BRAND_DRUG: drug('Non-Preferred Brand Drugs', sbcTable),
  SPECIALTY_DRUG: drug(specialtyDrugBenefit, sbcTable),
  OVER_THE_COUNTER_DRUG: {
    benefit: null,
    unit: 'ITEM',
    scope: 'DRUG',
    source: `${calculator}: over-the-counter drugs are not covered`,
  },
} as const satisfies Record<string, ServiceMapping>;

export type ServiceCategory = keyof typeof serviceMappings;

export const mappingFor = (service: string): ServiceMapping | undefined =>
  Object.hasOwn(serviceMappings, service) ? serviceMappings[service as ServiceCategory] : undefined;
