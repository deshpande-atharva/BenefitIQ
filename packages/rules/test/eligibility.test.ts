import { describe, expect, it } from 'vitest';
import {
  compare,
  variantExclusions,
  variantKind,
  type IchraStatus,
  type VariationKind,
} from '../src/index.ts';
import { exclusionReason } from '../src/eligibility.ts';
import { household, plan, scenario, snapshot, standardOnly } from './support/fixtures.ts';

const variant = (suffix: string, csrVariation: string, planId = '90001ZZ0010001') =>
  plan([], { planId, variantId: `${planId}-${suffix}`, csrVariation });

describe('variant kinds', () => {
  it.each([
    ['Standard Expanded Bronze Off Exchange Plan', 'STANDARD_OFF_EXCHANGE'],
    ['Standard Gold On Exchange Plan', 'STANDARD_ON_EXCHANGE'],
    ['73% AV Level Silver Plan', 'SILVER_73'],
    ['87% AV Level Silver Plan', 'SILVER_87'],
    ['94% AV Level Silver Plan', 'SILVER_94'],
    ['Zero Cost Sharing Plan Variation', 'ZERO_COST_SHARING'],
    ['Limited Cost Sharing Plan Variation', 'LIMITED_COST_SHARING'],
    ['A Standard Gold On Exchange Plan', null],
    ['Standard Gold On Exchange Plan 2', null],
    ['toString', null],
    ['', null],
  ])('reads %s', (csrVariation, kind) => {
    expect(variantKind({ csrVariation })).toBe(kind);
  });
});

describe('exclusion', () => {
  const standard = variant('01', 'Standard Silver On Exchange Plan');
  const variations: Record<VariationKind, ReturnType<typeof variant>> = {
    SILVER_73: variant('04', '73% AV Level Silver Plan'),
    SILVER_87: variant('05', '87% AV Level Silver Plan'),
    SILVER_94: variant('06', '94% AV Level Silver Plan'),
    ZERO_COST_SHARING: variant('02', 'Zero Cost Sharing Plan Variation'),
    LIMITED_COST_SHARING: variant('03', 'Limited Cost Sharing Plan Variation'),
  };
  const offered = [standard, ...Object.values(variations)];
  const statuses: Record<IchraStatus, boolean> = {
    ACCEPTED: true,
    AFFORDABLE: true,
    UNAFFORDABLE_AND_OPTED_OUT: false,
    NOT_OFFERED: false,
  };

  it('follows the tax credit for every variation except the limited one', () => {
    for (const [ichra, barred] of Object.entries(statuses) as [IchraStatus, boolean][])
      for (const [variation, own] of Object.entries(variations) as [
        VariationKind,
        typeof standard,
      ][]) {
        const lost = barred && variation !== 'LIMITED_COST_SHARING';
        const reason = (item: typeof standard) =>
          exclusionReason(item, offered, { ichra, variation });
        expect(reason(own)).toBe(lost ? 'ICHRA_BARS_PREMIUM_TAX_CREDIT' : null);
        expect(reason(standard)).toBe(lost ? null : 'REPLACED_BY_VARIATION');
        for (const other of Object.values(variations))
          if (other !== own) expect(reason(other)).toBe('NOT_DECLARED_ELIGIBLE');
      }
  });

  it('keeps a standard plan that has no such variation', () => {
    const gold = variant('01', 'Standard Gold On Exchange Plan', '90001ZZ0010002');
    expect(
      exclusionReason(gold, [...offered, gold], { ichra: 'NOT_OFFERED', variation: 'SILVER_94' }),
    ).toBeNull();
  });

  it('is listed with its source, even for a plan that was asked for by id', () => {
    const unknown = variant('07', 'Another Variation');
    const input = {
      snapshot: snapshot(...offered, unknown),
      household: household(),
      eligibility: standardOnly,
      scenarios: [scenario('none')],
    };
    const result = compare({
      ...input,
      variantIds: [unknown.variantId, variations.SILVER_73.variantId, standard.variantId],
    });
    if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
    expect(result.excluded).toEqual([
      {
        variantId: unknown.variantId,
        reason: 'VARIANT_KIND_UNKNOWN',
        source: variantExclusions.VARIANT_KIND_UNKNOWN.source,
      },
      {
        variantId: variations.SILVER_73.variantId,
        reason: 'NOT_DECLARED_ELIGIBLE',
        source: variantExclusions.NOT_DECLARED_ELIGIBLE.source,
      },
    ]);
    expect(result.worstCases.map((item) => item.variantId)).toEqual([standard.variantId]);
    expect(result.eligibility).toEqual(standardOnly);
  });
});
