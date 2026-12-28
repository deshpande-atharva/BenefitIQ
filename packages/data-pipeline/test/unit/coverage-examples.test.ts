import { cents, type PlanBenefit, type PlanSnapshot, type PlanVariant } from '@benefitiq/rules';
import { expect, it } from 'vitest';
import { renderExampleReport } from '../../src/coverage-example-report.ts';
import {
  compareExamples,
  roundForExample,
  withinTolerance,
  type FiledVariant,
} from '../../src/coverage-examples.ts';
import { Row } from '../../src/csv.ts';

const usd = (dollars: number) => cents(BigInt(Math.round(dollars * 100)));

it('rounds as the CMS instructions say', () => {
  expect(
    [0, 4.99, 5, 94.99, 99.99, 100, 149.99, 150, 2_609.93].map((value) =>
      roundForExample(usd(value)),
    ),
  ).toEqual([0, 0, 10, 90, 100, 100, 100, 200, 2_600].map(usd));
});

it('accepts a difference of one rounding step', () => {
  const at = (value: number) => [usd(value), usd(0), usd(0)] as const;
  expect(withinTolerance(at(50), at(60))).toBe(true);
  expect(withinTolerance(at(50), at(70))).toBe(false);
  expect(withinTolerance(at(100), at(90))).toBe(true);
  expect(withinTolerance(at(1_000), at(1_100))).toBe(true);
  expect(withinTolerance(at(1_000), at(1_200))).toBe(false);
});

const names = [
  'Prenatal and Postnatal Care',
  'Delivery and All Inpatient Services for Maternity Care',
  'Laboratory Outpatient and Professional Services',
  'X-rays and Diagnostic Imaging',
  'Preventive Care/Screening/Immunization',
  'Generic Drugs',
  'Durable Medical Equipment',
  'Diabetes Education',
  'Primary Care Visit to Treat an Injury or Illness',
  'Specialist Visit',
  'Emergency Transportation/Ambulance',
  'Emergency Room Services',
  'Outpatient Facility Fee (e.g., Ambulatory Surgery Center)',
  'Outpatient Rehabilitation Services',
];

/** A plan with a $9,000 deductible that applies to everything except preventive care. */
function variant(
  variantId: string,
  fracture: string,
  unsupported = false,
  copayment = '$0',
): FiledVariant {
  const benefits = names.map((name): PlanBenefit => ({
    name,
    covered: true,
    excludedFromMoop: false,
    quantityLimit: null,
    hasExplanation: false,
    terms: unsupported
      ? { status: 'unsupported', reason: 'COMBINATION_UNDEFINED' }
      : {
          status: 'supported',
          value: { kind: 'none', deductible: name.startsWith('Preventive') ? 'exempt' : 'after' },
        },
  }));
  const plan: PlanVariant = {
    variantId,
    planId: variantId.slice(0, 14),
    issuerId: variantId.slice(0, 5),
    name: 'Example Plan',
    metalLevel: 'Bronze',
    csrVariation: 'Standard',
    partialCounty: false,
    deductiblesIntegrated: true,
    moopIntegrated: true,
    limits: (['DEDUCTIBLE', 'MOOP'] as const).map((limitType) => ({
      limitType,
      scope: 'COMBINED',
      coverage: 'INDIVIDUAL',
      cents: usd(9_000),
    })),
    rates: [],
    benefits: Object.fromEntries(benefits.map((item) => [item.name, item])),
    modifiers: {
      freePrimaryCareVisits: 0,
      primaryCareCopayVisits: 0,
      inpatientCopayMaximumDays: 0,
      specialtyDrugMaximum: null,
    },
  };
  const snapshot: PlanSnapshot = {
    datasetVersionId: '1',
    planYear: 2027,
    stateCode: 'ZZ',
    countyFips: '99001',
    ratingArea: 1,
    variants: [plan],
  };
  const filed: Record<string, string> = { PlanId: variantId, IssuerId: variantId.slice(0, 5) };
  // Childbirth is filed as if prenatal tests were free: $12,686.85 reaches the deductible anyway.
  for (const [prefix, deductible] of [
    ['SBCHavingaBaby', '$9,000'],
    ['SBCHavingDiabetes', '$5,400'],
    ['SBCHavingSimplefracture', fracture],
  ] as const) {
    filed[`${prefix}Deductible`] = deductible;
    filed[`${prefix}Copayment`] = prefix === 'SBCHavingSimplefracture' ? copayment : '$0';
    filed[`${prefix}Coinsurance`] = '$0';
  }
  const columns = new Map(Object.keys(filed).map((name, index) => [name, index]));
  return { row: new Row(2, Object.values(filed), columns), snapshot };
}

/** Adds the variant that pays nothing, which an issuer can file for a limited one. */
function withZeroCostSharing(limited: FiledVariant): FiledVariant {
  const [plan] = limited.snapshot.variants;
  if (!plan) throw new Error('no plan');
  const benefits = Object.fromEntries(
    Object.entries(plan.benefits).map(([name, benefit]) => [
      name,
      {
        ...benefit,
        terms: { status: 'supported', value: { kind: 'none', deductible: 'exempt' } } as const,
      },
    ]),
  );
  const zero = { ...plan, variantId: plan.variantId.replace(/-03$/, '-02'), benefits };
  return { ...limited, snapshot: { ...limited.snapshot, variants: [plan, zero] } };
}

const classify = (...variants: FiledVariant[]) =>
  compareExamples(variants)
    .filter((item) => item.scenarioId === 'cms-simple-fracture')
    .map(({ variantId, classification, reasons }) => [variantId, classification, ...reasons]);

it('classifies matches, reproduced causes and plans it cannot calculate', () => {
  expect(
    classify(
      variant('90001ZZ0010001-01', '$2,800'),
      withZeroCostSharing(variant('90001ZZ0010001-03', '$0')),
      variant('90001ZZ0010002-03', '$0'),
      variant('90001ZZ0010001-02', '$0', true),
      variant('90002ZZ0010001-01', '$2,170'),
    ),
  ).toEqual([
    ['90001ZZ0010001-01', 'MATCH_WITHIN_TOLERANCE'],
    ['90001ZZ0010001-03', 'MISMATCH_EXPLAINED', 'LIMITED_COST_SHARING_FILED_AS_ZERO'],
    ['90001ZZ0010002-03', 'MISMATCH_UNEXPLAINED'],
    ['90001ZZ0010001-02', 'NOT_COMPARED', 'COMBINATION_UNDEFINED'],
    ['90002ZZ0010001-01', 'MISMATCH_UNEXPLAINED'],
  ]);
});

function withServiceCopay(
  name: string,
  deductible: string,
  copayment = '$0',
  copay = 30_000n,
): FiledVariant {
  const filed = variant('90003ZZ0010001-01', deductible, false, copayment);
  const [plan] = filed.snapshot.variants;
  const benefit = plan?.benefits[name];
  if (!plan || !benefit) throw new Error('no benefit');
  const terms = {
    status: 'supported',
    value: { kind: 'copay', cents: copay, unit: 'service', deductible: 'exempt' },
  } as const;
  const benefits = { ...plan.benefits, [name]: { ...benefit, terms } };
  return { ...filed, snapshot: { ...filed.snapshot, variants: [{ ...plan, benefits }] } };
}

it('explains a mismatch only by recalculating it under a convention', () => {
  const withTherapyCopay = (deductible: string) =>
    withServiceCopay('Outpatient Rehabilitation Services', deductible);
  // Every service, therapy included, goes to the deductible only if therapy is facility care.
  expect(compareExamples([withTherapyCopay('$2,800')]).at(-1)).toMatchObject({
    classification: 'MISMATCH_EXPLAINED',
    reasons: ['THERAPY_AS_FACILITY'],
    reproducedAloneBy: ['THERAPY_AS_FACILITY'],
    contradictions: [],
  });
  expect(compareExamples([withTherapyCopay('$1,500')]).at(-1)).toMatchObject({
    classification: 'MISMATCH_UNEXPLAINED',
    reasons: [],
    reproducedAloneBy: [],
  });
});

it('prices one emergency visit with one copay, as the engine does', () => {
  // Emergency care costs $357.31, $49.72 and $335.16. The rest of the example is $2,043.64.
  const filed = (copayment: string) =>
    compareExamples([withServiceCopay('Emergency Room Services', '$2,000', copayment)]).at(-1);
  expect(filed('$300')?.classification).toBe('MATCH_WITHIN_TOLERANCE');
  expect(filed('$700')?.classification).toBe('MISMATCH_UNEXPLAINED');
});

it('can price the specialist services of one visit as a single service', () => {
  // Visits cost $127.51, $132.03 and $81.66. Two share a visit, so $341.20 becomes $300 or less.
  const result = compareExamples([
    withServiceCopay('Specialist Visit', '$2,400', '$190', 11_000n),
  ]).at(-1);
  expect(result).toMatchObject({
    classification: 'MISMATCH_EXPLAINED',
    reasons: ['ONE_SPECIALIST_COPAY_PER_VISIT'],
  });
});

it('reports filed examples that contradict the plan', () => {
  const found = (fracture: string, prefix = 'SBCHavingSimplefracture') => {
    const plan = variant('90001ZZ0010001-01', fracture);
    return compareExamples([plan])
      .filter((item) => prefix.endsWith('fracture') === (item.scenarioId === 'cms-simple-fracture'))
      .flatMap((item) => item.contradictions);
  };
  // The example costs $2,785.83, of which emergency care is $742.19.
  expect(found('$2,000')).toEqual(['EMERGENCY_CARE_LEFT_OUT_OF_DEDUCTIBLE']);
  expect(found('$2,800')).toEqual([]);
  expect(found('$9,100')).toEqual(['DEDUCTIBLE_ABOVE_PLAN_DEDUCTIBLE']);
  expect(found('$9,200')).toEqual(['DEDUCTIBLE_ABOVE_PLAN_DEDUCTIBLE', 'TOTAL_ABOVE_PLAN_MOOP']);
});

it('leaves a mismatch without a listed cause unexplained, and reports it only with a finding', () => {
  const results = compareExamples([variant('90001ZZ0010001-01', '$0')]);
  expect(results.at(-1)?.classification).toBe('MISMATCH_UNEXPLAINED');
  expect(() => renderExampleReport(results, '1')).toThrow('No finding is written');
});

it('refuses a filed amount it cannot read', () => {
  expect(() => compareExamples([variant('90001ZZ0010001-01', 'about $5')])).toThrow(
    'SBCHavingSimplefractureDeductible: "about $5"',
  );
});
