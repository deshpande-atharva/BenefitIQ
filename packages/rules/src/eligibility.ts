import type { PlanVariant } from './types.ts';

/** The plan variations of 45 CFR 156.420, and the two standard forms of a plan. */
export type VariantKind =
  | 'STANDARD_ON_EXCHANGE'
  | 'STANDARD_OFF_EXCHANGE'
  | 'SILVER_73'
  | 'SILVER_87'
  | 'SILVER_94'
  | 'ZERO_COST_SHARING'
  | 'LIMITED_COST_SHARING';

export type VariationKind = Exclude<VariantKind, `STANDARD_${string}`>;

/** How the household stands with an ICHRA. Every state but the last two bars the tax credit. */
export type IchraStatus = 'ACCEPTED' | 'AFFORDABLE' | 'UNAFFORDABLE_AND_OPTED_OUT' | 'NOT_OFFERED';

/** Declared by the caller. The engine does not determine eligibility. */
export interface VariantEligibility {
  readonly ichra: IchraStatus;
  /** The variation an Exchange determined. Null when the household has no such determination. */
  readonly variation: VariationKind | null;
}

export const variantExclusions = {
  ICHRA_BARS_PREMIUM_TAX_CREDIT: {
    statement:
      'The variation requires premium tax credit eligibility, which an accepted or affordable ICHRA rules out.',
    source:
      '26 CFR 1.36B-2(c)(3)(i)(B); 26 CFR 54.9802-4(c)(6)(ii)(D); 45 CFR 155.305(g)(1)(i)(B) and 155.350(a)(1)(i)',
  },
  NOT_DECLARED_ELIGIBLE: {
    statement: 'The household is not declared eligible for this variation.',
    source: '45 CFR 155.305(g), 155.350 and 156.410(b)(4)',
  },
  REPLACED_BY_VARIATION: {
    statement:
      'The issuer must assign the household to the variation of this plan that it is eligible for.',
    source: '45 CFR 156.410(b)(1) to (3)',
  },
  VARIANT_KIND_UNKNOWN: {
    statement: 'The filed variation type is not one the engine knows.',
    source: 'Plan Attributes PUF, CSRVariationType',
  },
} as const;

export type VariantExclusionReason = keyof typeof variantExclusions;

export interface ExcludedVariant {
  readonly variantId: string;
  readonly reason: VariantExclusionReason;
  readonly source: string;
}

const variations: Readonly<Record<string, VariationKind>> = {
  '73% AV Level Silver Plan': 'SILVER_73',
  '87% AV Level Silver Plan': 'SILVER_87',
  '94% AV Level Silver Plan': 'SILVER_94',
  'Zero Cost Sharing Plan Variation': 'ZERO_COST_SHARING',
  'Limited Cost Sharing Plan Variation': 'LIMITED_COST_SHARING',
};

/** Null when the filed text is not a known kind. */
export function variantKind({
  csrVariation,
}: Pick<PlanVariant, 'csrVariation'>): VariantKind | null {
  const standard = /^Standard (?:\w+ )+(On|Off) Exchange Plan$/.exec(csrVariation)?.[1];
  if (standard !== undefined)
    return standard === 'On' ? 'STANDARD_ON_EXCHANGE' : 'STANDARD_OFF_EXCHANGE';
  return Object.hasOwn(variations, csrVariation) ? (variations[csrVariation] ?? null) : null;
}

const barsTaxCredit = (status: IchraStatus) => status === 'ACCEPTED' || status === 'AFFORDABLE';

/**
 * Which of the snapshot's variants a household may be shown. `offered` holds every variant in the
 * county, because a plan is replaced only where its variation exists.
 */
export function exclusionReason(
  variant: PlanVariant,
  offered: Iterable<PlanVariant>,
  { ichra, variation }: VariantEligibility,
): VariantExclusionReason | null {
  const kind = variantKind(variant);
  if (kind === null) return 'VARIANT_KIND_UNKNOWN';
  if (kind === 'STANDARD_OFF_EXCHANGE') return null;
  // The limited variation is the only one that does not depend on the premium tax credit.
  const granted = variation !== 'LIMITED_COST_SHARING' && barsTaxCredit(ichra) ? null : variation;
  if (kind !== 'STANDARD_ON_EXCHANGE') {
    if (kind === granted) return null;
    return kind === variation ? 'ICHRA_BARS_PREMIUM_TAX_CREDIT' : 'NOT_DECLARED_ELIGIBLE';
  }
  if (granted === null) return null;
  for (const other of offered)
    if (other.planId === variant.planId && variantKind(other) === granted)
      return 'REPLACED_BY_VARIATION';
  return null;
}
