import { parseCents, parseCostSharing } from '@benefitiq/domain';
import {
  cents,
  type Amount,
  type CareEvent,
  type Cents,
  type Household,
  type Member,
  type PlanBenefit,
  type PlanLimit,
  type PlanModifiers,
  type PlanRate,
  type PlanSnapshot,
  type PlanVariant,
  type Scenario,
  type ServiceCategory,
  type VariantEligibility,
} from '../../src/index.ts';

export function usd(text: string): Cents {
  const parsed = parseCents(text);
  if (!parsed.ok) throw new Error(`${text}: ${parsed.error}`);
  return cents(parsed.value);
}

export const rate = (ageBand: string, amount: string, tobacco = false): PlanRate => ({
  ageBand,
  tobacco,
  effectiveOn: '2027-01-01',
  expiresOn: '2027-12-31',
  cents: usd(amount),
});

export const rates: readonly PlanRate[] = [
  rate('0-14', '200.00'),
  rate('16', '250.00'),
  rate('20', '300.00'),
  rate('20', '360.00', true),
  rate('21', '400.00'),
  rate('40', '511.20'),
  rate('40', '613.44', true),
  rate('63', '1150.00'),
  rate('64 and over', '1200.00'),
];

export const limit = (
  limitType: PlanLimit['limitType'],
  coverage: PlanLimit['coverage'],
  amount: string | null,
  scope: PlanLimit['scope'] = 'COMBINED',
): PlanLimit => ({ limitType, scope, coverage, cents: amount === null ? null : usd(amount) });

/** Limits for one kind of benefit: individual, then family per person and per group. */
export const limits = (
  limitType: PlanLimit['limitType'],
  [individual, person, group]: readonly [string | null, string | null, string | null],
  scope: PlanLimit['scope'] = 'COMBINED',
): PlanLimit[] => [
  limit(limitType, 'INDIVIDUAL', individual, scope),
  limit(limitType, 'FAMILY_PER_PERSON', person, scope),
  limit(limitType, 'FAMILY_PER_GROUP', group, scope),
];

/** A covered benefit, described with the text used in the plan files. */
export function benefit(
  name: string,
  copay: string,
  coinsurance: string,
  extra: Partial<PlanBenefit> = {},
): PlanBenefit {
  return {
    name,
    covered: true,
    excludedFromMoop: false,
    quantityLimit: null,
    hasExplanation: false,
    terms: parseCostSharing(copay, coinsurance, 'inNetworkTier1'),
    ...extra,
  };
}

export const notCovered = (name: string): PlanBenefit => ({
  name,
  covered: false,
  excludedFromMoop: null,
  quantityLimit: null,
  hasExplanation: false,
  terms: null,
});

export const names = {
  primaryCare: 'Primary Care Visit to Treat an Injury or Illness',
  specialist: 'Specialist Visit',
  laboratory: 'Laboratory Outpatient and Professional Services',
  emergency: 'Emergency Room Services',
  imaging: 'Imaging (CT/PET Scans, MRIs)',
  inpatient: 'Inpatient Hospital Services (e.g., Hospital Stay)',
  maternity: 'Delivery and All Inpatient Services for Maternity Care',
  therapy: 'Outpatient Rehabilitation Services',
  equipment: 'Durable Medical Equipment',
  generic: 'Generic Drugs',
  specialty: 'Specialty Drugs',
} as const;

export const noModifiers: PlanModifiers = {
  freePrimaryCareVisits: 0,
  primaryCareCopayVisits: 0,
  inpatientCopayMaximumDays: 0,
  specialtyDrugMaximum: null,
};

export function plan(
  benefits: readonly PlanBenefit[],
  extra: Partial<PlanVariant> = {},
): PlanVariant {
  return {
    variantId: '90001ZZ0010001-01',
    planId: '90001ZZ0010001',
    issuerId: '90001',
    name: 'Example Plan',
    metalLevel: 'Silver',
    csrVariation: 'Standard Silver On Exchange Plan',
    partialCounty: false,
    deductiblesIntegrated: true,
    moopIntegrated: true,
    limits: [
      ...limits('DEDUCTIBLE', ['1000', '1000', '1500']),
      ...limits('MOOP', ['3000', '3000', '4000']),
    ],
    rates,
    modifiers: noModifiers,
    ...extra,
    benefits: Object.fromEntries(benefits.map((item) => [item.name, item])),
  };
}

export const standardOnly: VariantEligibility = { ichra: 'NOT_OFFERED', variation: null };

export const snapshot = (...variants: readonly PlanVariant[]): PlanSnapshot => ({
  datasetVersionId: '7',
  planYear: 2027,
  stateCode: 'ZZ',
  countyFips: '99001',
  ratingArea: 1,
  variants,
});

export const member = (
  id: string,
  relationship: Member['relationship'],
  dateOfBirth: string,
  usesTobacco = false,
): Member => ({ id, relationship, dateOfBirth, usesTobacco });

/** Aged 40 on January 1, 2027. */
export const adult = member('ana', 'SELF', '1986-06-15');

export const household = (
  members: readonly Member[] = [adult],
  extra: Partial<Household> = {},
): Household => ({ members, coverageEffectiveOn: '2027-01-01', ...extra });

export const event = (
  service: ServiceCategory,
  amount: string,
  extra: Partial<CareEvent> = {},
): Omit<CareEvent, 'id' | 'order'> => ({
  memberId: 'ana',
  service,
  units: 1,
  allowedAmount: usd(amount),
  provenance: { kind: 'ASSUMPTION', reference: 'Test value' },
  network: 'IN_TIER_1',
  ...extra,
});

export const numbered = (events: readonly Omit<CareEvent, 'id' | 'order'>[]): CareEvent[] =>
  events.map((item, index) => ({ ...item, id: `e${String(index + 1)}`, order: index + 1 }));

export const scenario = (
  id: string,
  ...events: readonly Omit<CareEvent, 'id' | 'order'>[]
): Scenario => ({
  id,
  version: 1,
  title: id,
  label: 'Test',
  source: 'Test',
  events: numbered(events),
});

export const knownCents = (amount: Amount): bigint | string =>
  amount.state === 'KNOWN' ? amount.cents : amount.state;
