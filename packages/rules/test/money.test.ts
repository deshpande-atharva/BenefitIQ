import type { CostSharing } from '@benefitiq/domain';
import { rational } from '@benefitiq/domain';
import { describe, expect, it } from 'vitest';
import { charge } from '../src/charge.ts';
import {
  canonicalize,
  evaluate,
  round,
  type CareEvent,
  type Household,
  type PlanBenefit,
  type PlanVariant,
} from '../src/index.ts';
import {
  adult,
  benefit,
  event,
  household,
  knownCents,
  limit,
  member,
  names,
  noModifiers,
  plan,
  scenario,
  snapshot,
  usd,
} from './support/fixtures.ts';

const couple = household([adult, member('ben', 'SPOUSE', '1986-06-15')]);

function run(
  variant: PlanVariant,
  events: readonly Omit<CareEvent, 'id' | 'order'>[],
  people: Household = household(),
) {
  const result = evaluate({
    snapshot: snapshot(variant),
    countyFips: '99001',
    variantId: variant.variantId,
    household: people,
    scenario: scenario('care', ...events),
  });
  if (result.status !== 'EVALUATED' || !result.care) throw new Error('Expected an evaluation');
  return { ...result, care: result.care };
}

describe('charges for one service', () => {
  const input = {
    allowed: usd('500'),
    deductibleLeft: usd('200'),
    moopLeft: usd('3000'),
    copayDue: usd('0'),
  };
  const nothing = { deductible: 0n, copay: 0n, coinsurance: 0n, uncappedCopay: 0n };

  it('leave an open deductible alone when the terms are exempt from it', () => {
    const free: CostSharing = { kind: 'none', deductible: 'exempt' };
    const half: CostSharing = {
      kind: 'coinsurance',
      rate: rational(1n, 2n),
      deductible: 'exempt',
    };
    expect(charge(free, input)).toEqual(nothing);
    expect(charge(half, input)).toEqual({ ...nothing, coinsurance: usd('250') });
  });

  it('take the deductible first when the terms come after it', () => {
    const free: CostSharing = { kind: 'none', deductible: 'after' };
    const half: CostSharing = { kind: 'coinsurance', rate: rational(1n, 2n), deductible: 'after' };
    expect(charge(free, input)).toEqual({ ...nothing, deductible: usd('200') });
    expect(charge(half, input)).toEqual({
      ...nothing,
      deductible: usd('200'),
      coinsurance: usd('150'),
    });
  });
});

describe('limits that are filed without an amount', () => {
  const tests = plan([benefit(names.laboratory, 'Not Applicable', '20.00%')]);
  const without = (coverage: string, limitType: string) => ({
    ...tests,
    limits: tests.limits.map((item) =>
      item.coverage === coverage && item.limitType === limitType ? { ...item, cents: null } : item,
    ),
  });
  const unknown = { state: 'UNKNOWN', reason: 'LIMIT_NOT_FILED' };

  it('make a service unknown for one person', () => {
    const { care } = run(without('INDIVIDUAL', 'MOOP'), [event('LABORATORY', '50')]);
    expect(care.lines[0]?.result).toEqual(unknown);
  });

  it('make a service unknown when its deductible has no amount', () => {
    const variant = without('INDIVIDUAL', 'DEDUCTIBLE');
    const after = benefit(
      names.laboratory,
      'Not Applicable',
      '20.00% Coinsurance after deductible',
    );
    const { care } = run({ ...variant, benefits: { [names.laboratory]: after } }, [
      event('LABORATORY', '50'),
    ]);
    expect(care.lines[0]?.result).toEqual(unknown);
  });

  it('make a service unknown for a family only when the shared limit is missing', () => {
    const line = (variant: PlanVariant) =>
      run(variant, [event('LABORATORY', '50')], couple).care.lines[0]?.result;
    expect(line(without('FAMILY_PER_GROUP', 'MOOP'))).toEqual(unknown);
    expect(line(without('FAMILY_PER_PERSON', 'MOOP'))).toMatchObject({ state: 'KNOWN' });
  });

  it('make the worst case unknown, whether the limit is empty or absent', () => {
    const gaps = [{ component: 'outOfPocketMaximum', state: 'UNKNOWN', reason: 'LIMIT_NOT_FILED' }];
    const empty = run(without('INDIVIDUAL', 'MOOP'), []).worstCase;
    const absent = run(
      { ...tests, limits: tests.limits.filter((item) => item.limitType !== 'MOOP') },
      [],
    ).worstCase;
    for (const worst of [empty, absent]) {
      expect(worst?.outOfPocketMaximum).toEqual({ state: 'UNKNOWN', gaps });
      expect(worst?.bound).toEqual({ state: 'UNKNOWN', gaps });
    }
  });

  it('leave the bound unsupported when the premium is, and explain every exclusion', () => {
    const worst = run({ ...tests, rates: [] }, []).worstCase;
    expect(worst?.netPremium.state).toBe('UNSUPPORTED');
    for (const { statement } of worst?.exclusions ?? []) expect(statement).toMatch(/^[A-Z].+\.$/);
    expect(worst?.exclusions.length).toBeGreaterThan(4);
  });

  it('add separate medical and drug maximums, and need both', () => {
    const separate = (drug: string | null) =>
      run(
        plan([], {
          moopIntegrated: false,
          limits: [
            limit('MOOP', 'INDIVIDUAL', '3000', 'MEDICAL'),
            limit('MOOP', 'INDIVIDUAL', drug, 'DRUG'),
          ],
        }),
        [],
      ).worstCase?.outOfPocketMaximum ?? { state: 'UNKNOWN', gaps: [] };
    expect(knownCents(separate('500'))).toBe(usd('3500'));
    expect(knownCents(separate(null))).toBe('UNKNOWN');
  });
});

describe('services that cost nothing or stay unknown', () => {
  const limited = (extra: Partial<PlanBenefit> = {}) =>
    benefit(names.specialist, '$30.00', 'Not Applicable', {
      quantityLimit: { quantity: '1', unit: 'Visit(s) per Year' },
      ...extra,
    });
  const visits = [event('SPECIALIST_VISIT', '200', { units: 2 })];

  it('charge a visit past the limit in full, even when the plan leaves other terms out', () => {
    const { care } = run(plan([limited({ excludedFromMoop: null })]), visits);
    expect(care.lines.map((line) => line.result)).toEqual([
      { state: 'UNKNOWN', reason: 'MOOP_TREATMENT_NOT_FILED' },
      {
        state: 'KNOWN',
        deductible: 0n,
        copay: 0n,
        coinsurance: 0n,
        planPayment: 0n,
        qualifying: 0n,
        nonQualifying: 0n,
        nonCovered: usd('100'),
      },
    ]);
  });

  it('are unknown when earlier use is, and unsupported when the limit cannot be measured', () => {
    const away = event('SPECIALIST_VISIT', '100', { network: 'OUT_OF_NETWORK' });
    expect(run(plan([limited()]), [away, ...visits]).care.lines[1]?.result).toEqual({
      state: 'UNKNOWN',
      reason: 'PRIOR_USE_UNCERTAIN',
    });
    const episode = limited({ quantityLimit: { quantity: '1', unit: 'Visit(s) per Episode' } });
    expect(run(plan([episode]), visits).care.lines[1]?.result).toEqual({
      state: 'UNSUPPORTED',
      reason: 'QUANTITY_LIMIT_NOT_MODELED',
    });
  });

  it('ignore the coinsurance maximum on a specialty drug that has a copay', () => {
    const drug = plan([benefit(names.specialty, '$150.00', 'Not Applicable')], {
      modifiers: { ...noModifiers, specialtyDrugMaximum: usd('100') },
    });
    const { care } = run(drug, [event('SPECIALTY_DRUG', '900')]);
    expect(care.lines[0]?.result).toMatchObject({ state: 'KNOWN', copay: usd('150') });
  });

  it('apply the specialty drug maximum to no other drug', () => {
    const drug = plan([benefit(names.generic, 'Not Applicable', '50.00%')], {
      modifiers: { ...noModifiers, specialtyDrugMaximum: usd('100') },
    });
    const { care } = run(drug, [event('GENERIC_DRUG', '900')]);
    expect(care.lines[0]?.result).toMatchObject({ state: 'KNOWN', coinsurance: usd('450') });
  });

  it('charge each stay its own copay when nothing says the services belong together', () => {
    const hospital = plan([benefit(names.inpatient, '$300.00 Copay per Stay', 'Not Applicable')]);
    const { care } = run(hospital, [
      event('INPATIENT_STAY', '5000'),
      event('INPATIENT_STAY', '5000'),
    ]);
    expect(care.lines.map((line) => line.result)).toMatchObject([
      { copay: usd('300') },
      { copay: usd('300') },
    ]);
    expect(care.lines.map((line) => line.result.state)).toEqual(['KNOWN', 'KNOWN']);
  });

  it('record how a copay before the deductible is treated', () => {
    const untilMet = benefit(names.specialist, '$30.00 Copay with deductible', '0.00%');
    expect(untilMet.terms).toMatchObject({ value: { kind: 'copayUntilDeductibleMet' } });
    const { assumptions } = run(plan([untilMet]), [event('SPECIALIST_VISIT', '100')]);
    expect(assumptions).toContain('COPAY_NOT_IN_DEDUCTIBLE');
    expect(assumptions).not.toContain('DEDUCTIBLE_THEN_COPAY');
  });
});

describe('exact values', () => {
  it('refuse a rounding unit that is not positive', () => {
    for (const unit of [0n, -1n])
      expect(() => round(rational(5n, 1n), 'HALF_UP', unit)).toThrow(
        'The rounding unit must be positive',
      );
  });

  it('serialize zero in one way and refuse what is not plain data', () => {
    expect(canonicalize([-0, 0])).toBe('[0,0]');
    expect(() => canonicalize(0.5)).toThrow('Only integers can be serialized');
    expect(() => canonicalize(undefined)).toThrow('Cannot serialize undefined');
    expect(() => canonicalize(() => 1)).toThrow('Cannot serialize function');
    expect(() => canonicalize(new Map())).toThrow('Cannot serialize object');
    expect(() => canonicalize(new Date(0))).toThrow('Cannot serialize object');
  });
});
