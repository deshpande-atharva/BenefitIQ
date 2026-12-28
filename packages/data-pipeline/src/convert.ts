import { parseCents, parseCoinsurance, toJson } from '@benefitiq/domain';
import { costSharingEntries } from './cost-sharing-rows.ts';
import type { Row } from './csv.ts';
import type { InsertRow } from './insert.ts';

export const ageBands = [
  '0-14',
  ...Array.from({ length: 49 }, (_, index) => String(index + 15)),
  '64 and over',
];

/** Thrown for a source row that cannot be converted exactly. The row is quarantined. */
export class RowRejected extends Error {
  readonly reason: string;

  constructor(reason: string, detail: string) {
    super(detail);
    this.reason = reason;
  }
}

const optional = (value: string): string | null => (value === '' ? null : value);

function choice<T>(row: Row, column: string, options: Record<string, T>): T {
  const value = row.get(column);
  if (!Object.hasOwn(options, value))
    throw new RowRejected('INVALID_VALUE', `${column}: "${value}"`);
  return options[value] as T;
}

const yesNo = { Yes: true, No: false };

function cents(text: string, column: string): bigint {
  const amount = parseCents(text);
  if (!amount.ok) throw new RowRejected(amount.error, `${column}: "${text}"`);
  return amount.value;
}

function matching(row: Row, column: string, pattern: RegExp): string {
  const value = row.get(column);
  if (!pattern.test(value)) throw new RowRejected('INVALID_VALUE', `${column}: "${value}"`);
  return value;
}

export function issuerRow(row: Row): InsertRow {
  return {
    issuer_id: matching(row, 'IssuerId', /^\d{5}$/),
    name: row.get('IssuerMarketPlaceMarketingName'),
  };
}

export function planRow(row: Row): InsertRow {
  return {
    plan_id: matching(row, 'StandardComponentId', /^\d{5}[A-Z]{2}\d{7}$/),
    issuer_id: row.get('IssuerId'),
    name: row.get('PlanMarketingName'),
    product_id: row.get('HIOSProductId'),
    network_id: row.get('NetworkId'),
    service_area_id: row.get('ServiceAreaId'),
    formulary_id: row.get('FormularyId'),
    plan_type: row.get('PlanType'),
    metal_level: row.get('MetalLevel'),
    design_type: row.get('DesignType'),
    exchange_offering: row.get('QHPNonQHPTypeId'),
    child_only_offering: row.get('ChildOnlyOffering'),
    ehb_premium_fraction:
      row.get('EHBPercentTotalPremium') === ''
        ? null
        : matching(row, 'EHBPercentTotalPremium', /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/),
  };
}

const limitScopes = [
  ['M', 'MEDICAL'],
  ['D', 'DRUG'],
  ['T', 'COMBINED'],
] as const;
const limitNetworks = [
  ['InnTier1', 'IN_TIER_1'],
  ['InnTier2', 'IN_TIER_2'],
  ['OutOfNet', 'OUT_OF_NETWORK'],
  ['CombInnOon', 'COMBINED_IN_OUT'],
] as const;
const limitCoverages = [
  ['Individual', 'INDIVIDUAL', /^(?:Not Applicable|(\$\S+))$/],
  ['FamilyPerPerson', 'FAMILY_PER_PERSON', /^(?:per person not applicable|(\$\S+) per person)$/],
  ['FamilyPerGroup', 'FAMILY_PER_GROUP', /^(?:per group not applicable|(\$\S+) per group)$/],
] as const;

const visitsOrDays = (row: Row, column: string): number =>
  Number(matching(row, column, /^(?:0|[1-9]\d?)$/));

function modifierRow(row: Row, variantId: string): InsertRow {
  const maximum = row.get('SpecialtyDrugMaximumCoinsurance');
  return {
    variant_id: variantId,
    free_primary_care_visits: visitsOrDays(row, 'BeginPrimaryCareCostSharingAfterNumberOfVisits'),
    primary_care_copay_visits: visitsOrDays(
      row,
      'BeginPrimaryCareDeductibleCoinsuranceAfterNumberOfCopays',
    ),
    inpatient_copay_maximum_days: visitsOrDays(row, 'InpatientCopaymentMaximumDays'),
    specialty_drug_maximum_cents:
      maximum === '' ? null : String(cents(maximum, 'SpecialtyDrugMaximumCoinsurance')),
  };
}

export function variantRows(row: Row): {
  variant: InsertRow;
  limits: InsertRow[];
  modifier: InsertRow;
} {
  const variantId = matching(row, 'PlanId', /^\d{5}[A-Z]{2}\d{7}-\d{2}$/);
  if (!variantId.startsWith(`${row.get('StandardComponentId')}-`)) {
    throw new RowRejected('INVALID_VALUE', `PlanId: "${variantId}" is not a variant of the plan`);
  }
  const limits: InsertRow[] = [];
  const coinsurance: Record<string, unknown> = {};
  for (const [prefix, benefitScope] of limitScopes) {
    for (const [infix, network] of limitNetworks) {
      for (const [suffix, coverage, form] of limitCoverages) {
        for (const [limitType, column] of [
          ['DEDUCTIBLE', `${prefix}EHBDed${infix}${suffix}`],
          ['MOOP', `${prefix}EHB${infix}${suffix}MOOP`],
        ] as const) {
          const text = row.get(column);
          if (text === '') continue;
          const match = form.exec(text);
          if (!match) throw new RowRejected('MALFORMED_AMOUNT', `${column}: "${text}"`);
          limits.push({
            variant_id: variantId,
            limit_type: limitType,
            benefit_scope: benefitScope,
            network,
            coverage,
            raw_text: text,
            cents: match[1] === undefined ? null : String(cents(match[1], column)),
          });
        }
      }
      if (network !== 'IN_TIER_1' && network !== 'IN_TIER_2') continue;
      const column = `${prefix}EHBDed${infix}Coinsurance`;
      const text = row.get(column);
      if (text === '') continue;
      const parsed = parseCoinsurance(text);
      if (parsed.status === 'unsupported')
        throw new RowRejected(parsed.reason, `${column}: "${text}"`);
      coinsurance[`${benefitScope}/${network}`] = { text, value: toJson(parsed.value) };
    }
  }
  return {
    variant: {
      variant_id: variantId,
      plan_id: row.get('StandardComponentId'),
      name: row.get('PlanVariantMarketingName'),
      csr_variation: row.get('CSRVariationType'),
      hsa_eligible: choice(row, 'IsHSAEligible', yesNo),
      medical_drug_deductibles_integrated: choice(row, 'MedicalDrugDeductiblesIntegrated', yesNo),
      medical_drug_moop_integrated: choice(row, 'MedicalDrugMaximumOutofPocketIntegrated', yesNo),
      multiple_in_network_tiers: choice(row, 'MultipleInNetworkTiers', yesNo),
      sbc_url: optional(row.get('URLForSummaryofBenefitsCoverage')),
      default_coinsurance: coinsurance,
    },
    limits,
    modifier: modifierRow(row, variantId),
  };
}

export function ratingArea(row: Row): number {
  return Number(
    matching(row, 'RatingAreaId', /^Rating Area [1-9]\d*$/).slice('Rating Area '.length),
  );
}

function isoDate(row: Row, column: string): string {
  const value = matching(row, column, /^\d{4}-\d{2}-\d{2}$/);
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RowRejected('INVALID_VALUE', `${column}: "${value}"`);
  }
  return value;
}

/**
 * One row for the base rate, plus one for the tobacco rate when the plan files one. A plan without
 * a tobacco row does not rate on tobacco use.
 */
export function rateRows(row: Row): InsertRow[] {
  const age = row.get('Age');
  if (!ageBands.includes(age)) throw new RowRejected('INVALID_VALUE', `Age: "${age}"`);
  const usesTobacco = choice(row, 'Tobacco', {
    'No Preference': false,
    'Tobacco User/Non-Tobacco User': true,
  });
  const effectiveOn = isoDate(row, 'RateEffectiveDate');
  const expiresOn = isoDate(row, 'RateExpirationDate');
  if (expiresOn < effectiveOn)
    throw new RowRejected('INVALID_VALUE', 'The rate expires before it starts');
  if (!usesTobacco && row.get('IndividualTobaccoRate') !== '') {
    throw new RowRejected(
      'INVALID_VALUE',
      'A tobacco rate is filed for a plan without tobacco rating',
    );
  }
  const columns = usesTobacco ? ['IndividualRate', 'IndividualTobaccoRate'] : ['IndividualRate'];
  return columns.map((column, index) => {
    const amount = cents(row.get(column), column);
    if (amount === 0n) throw new RowRejected('ZERO_RATE', `${column}: "${row.get(column)}"`);
    return {
      plan_id: row.get('PlanId'),
      rating_area: ratingArea(row),
      age_band: age,
      tobacco: index === 1,
      effective_on: effectiveOn,
      expires_on: expiresOn,
      cents: String(amount),
    };
  });
}

export function benefitRows(
  row: Row,
  tiered: boolean,
): { benefit: InsertRow; costSharing: InsertRow[] } {
  const key = { variant_id: row.get('PlanId'), benefit_name: row.get('BenefitName') };
  if (key.benefit_name === '') throw new RowRejected('INVALID_VALUE', 'BenefitName: ""');
  const flag = { ...yesNo, '': null };
  const covered = choice(row, 'IsCovered', { Covered: true, 'Not Covered': false });
  const costSharing = costSharingEntries(row, tiered).map(
    ({ network, copay, coinsurance, result }) => {
      if (
        result.status === 'unsupported' &&
        (result.reason === 'MALFORMED_AMOUNT' || result.reason === 'TOO_MANY_DECIMALS')
      ) {
        throw new RowRejected(result.reason, `${network}: "${copay}" | "${coinsurance}"`);
      }
      return {
        ...key,
        network,
        copay_text: copay,
        coinsurance_text: coinsurance,
        parse_status: result.status === 'supported' ? 'SUPPORTED' : 'UNSUPPORTED',
        parsed: result.status === 'supported' ? toJson(result.value) : null,
        reason_code: result.status === 'supported' ? null : result.reason,
      };
    },
  );
  return {
    benefit: {
      ...key,
      is_covered: covered,
      is_ehb: choice(row, 'IsEHB', { Yes: true, '': false }),
      ehb_variance_reason: optional(row.get('EHBVarReason')),
      has_quantity_limit: choice(row, 'QuantLimitOnSvc', { Yes: true, No: false, '': false }),
      limit_quantity: optional(row.get('LimitQty')),
      limit_unit: optional(row.get('LimitUnit')),
      exclusions: optional(row.get('Exclusions')),
      explanation: optional(row.get('Explanation')),
      excluded_from_in_network_moop: choice(row, 'IsExclFromInnMOOP', flag),
      excluded_from_out_of_network_moop: choice(row, 'IsExclFromOonMOOP', flag),
    },
    costSharing,
  };
}
