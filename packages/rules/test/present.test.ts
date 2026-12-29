import { describe, expect, it } from 'vitest';
import {
  comparisonOptions,
  gapOf,
  presentAmount,
  presentComparison,
  presentEvaluation,
  presentReversal,
  reasonTexts,
} from '../present/index.ts';
import {
  compareForEmployee,
  evaluateForEmployee,
  findScenario,
  scenarioLibrary,
  serviceMappings,
  type OwnInputs,
} from '../src/index.ts';
import { adult, benefit, limits, plan, rate, snapshot, usd } from './support/fixtures.ts';

const everyBenefit = (copay: string, coinsurance: string) =>
  [...new Set(Object.values(serviceMappings).flatMap(({ benefit: name }) => name ?? []))].map(
    (name) => benefit(name, copay, coinsurance),
  );
const premium = (amount: string) => [rate('40', amount)];

/** One plan is cheaper to hold and the other cheaper to use, so their order can change. */
const lean = plan(everyBenefit('Not Applicable', '40.00% Coinsurance after deductible'), {
  variantId: 'lean-01',
  name: 'Lean',
  rates: premium('400'),
  limits: [
    ...limits('DEDUCTIBLE', ['5000', '5000', '10000']),
    ...limits('MOOP', ['9000', '9000', '18000']),
  ],
});
const rich = plan(everyBenefit('$10.00', 'Not Applicable'), {
  variantId: 'rich-01',
  name: 'Rich',
  rates: premium('600'),
});
/** Its copay and coinsurance have no defined order. */
const unclear = plan(everyBenefit('$25.00', '20.00%'), {
  variantId: 'unclear-01',
  name: 'Unclear',
  rates: premium('500'),
});
const reduced = plan([], {
  variantId: 'lean-05',
  name: 'Lean',
  csrVariation: '87% AV Level Silver Plan',
});
const plans = snapshot(rich, unclear, lean, reduced);

const own: OwnInputs = {
  members: [adult],
  coverageEffectiveOn: '2027-01-01',
  monthlyAllowance: usd('300'),
  affordableForEmployee: true,
};
const choices = {
  scenarioIds: scenarioLibrary.map(({ id }) => id),
  multiplier: '1/1',
  decision: 'ACCEPTED',
  variation: null,
} as const;
const compared = () => {
  const result = compareForEmployee(plans, own, choices);
  if (result.status === 'INVALID') throw new Error('invalid');
  return result;
};
const evaluated = (variantId: string, scenarioId: string) => {
  const result = evaluateForEmployee(plans, own, variantId, { ...choices, scenarioId });
  const variant = plans.variants.find((item) => item.variantId === variantId);
  const scenario = findScenario(scenarioId);
  if (result.status === 'INVALID' || !variant || !scenario) throw new Error('invalid');
  return { result, view: presentEvaluation(result, variant, scenario, 'hash') };
};

describe('texts', () => {
  it('explain every reason in a sentence', () => {
    for (const text of Object.values(reasonTexts)) expect(text).toMatch(/^[A-Z].+\.$/);
    expect(gapOf('offer', 'NO_ICHRA_OFFER')).toEqual({
      component: 'offer',
      state: 'UNKNOWN',
      reason: 'NO_ICHRA_OFFER',
      explanation: reasonTexts.NO_ICHRA_OFFER,
    });
  });

  it('give an amount only to a known amount', () => {
    const gaps = [{ component: 'care', state: 'UNKNOWN', reason: 'BENEFIT_NOT_FILED' }] as const;
    const shown = [{ component: 'care', explanation: reasonTexts.BENEFIT_NOT_FILED }];
    expect(presentAmount({ state: 'KNOWN', cents: usd('0') })).toEqual({
      state: 'KNOWN',
      cents: '0',
      atLeastCents: null,
      gaps: [],
    });
    expect(presentAmount({ state: 'PARTIAL', knownCents: usd('5'), gaps })).toMatchObject({
      cents: null,
      atLeastCents: '500',
      gaps: shown,
    });
    for (const state of ['UNKNOWN', 'UNSUPPORTED'] as const)
      expect(presentAmount({ state, gaps })).toMatchObject({
        state,
        cents: null,
        atLeastCents: null,
        gaps: shown,
      });
  });

  it('offer every published scenario and declared multiplier', () => {
    expect(comparisonOptions()).toMatchObject({
      scenarios: scenarioLibrary.map(({ id }) => ({ id })),
      multipliers: ['1/1', '1/2', '3/2'],
    });
  });
});

describe('a comparison', () => {
  it('lists plans by name and orders them only inside a scenario', () => {
    const result = compared();
    const view = presentComparison(result, plans, 'hash');
    expect(view.resultHash).toBe('hash');
    expect(view.plans.map(({ name }) => name)).toEqual(['Lean', 'Rich', 'Unclear']);
    expect(view.excluded).toMatchObject([
      { variantId: 'lean-05', reason: 'NOT_DECLARED_ELIGIBLE' },
    ]);
    expect(view.reversalCount).toBe(result.comparison.reversals.length);
    expect(view.scenarios.map(({ scenario }) => scenario.id)).toEqual(choices.scenarioIds);
    for (const [index, scenario] of view.scenarios.entries()) {
      const source = result.comparison.scenarios[index];
      expect(
        scenario.ranked.map(({ variantId, rank, totalCents }) => [variantId, rank, totalCents]),
      ).toEqual(source?.ranked.map((item) => [item.variantId, item.rank, String(item.totalCents)]));
      for (const item of scenario.unranked) {
        expect(item.state).not.toBe('KNOWN');
        expect(item.gaps.length).toBeGreaterThan(0);
      }
    }
    expect(view.scenarios.some(({ unranked }) => unranked.length > 0)).toBe(true);
    for (const { worstCase } of view.plans) {
      expect(worstCase.bound.state).toBe('KNOWN');
      expect(worstCase.exclusions.length).toBeGreaterThan(0);
    }
  });

  it('describes every pair of plans the same way from either side', () => {
    const result = compared();
    const view = presentComparison(result, plans, 'hash');
    const ids = result.comparison.worstCases.map(({ variantId }) => variantId);
    let reversals = 0;
    for (const [index, first] of ids.entries())
      for (const second of ids.slice(index + 1)) {
        const one = presentReversal(view, first, second);
        const other = presentReversal(view, second, first);
        expect(one).toEqual({
          first,
          second,
          reverses: other.reverses,
          firstCostsLessIn: other.secondCostsLessIn,
          secondCostsLessIn: other.firstCostsLessIn,
          notOrderedIn: other.notOrderedIn,
        });
        expect(
          [...one.firstCostsLessIn, ...one.secondCostsLessIn, ...one.notOrderedIn].sort(),
        ).toEqual([...choices.scenarioIds].sort());
        expect(one.reverses).toBe(
          one.firstCostsLessIn.length > 0 && one.secondCostsLessIn.length > 0,
        );
        if (one.reverses) reversals += 1;
      }
    expect(reversals).toBe(result.comparison.reversals.length);
    expect(presentReversal(view, 'lean-01', 'rich-01').reverses).toBe(true);
  });
});

describe('the detail of a plan', () => {
  it('adds up as the engine does', () => {
    const { view, result } = evaluated('rich-01', 'low-use');
    const care = result.evaluation?.care;
    expect(view.state).toBe('KNOWN');
    const sum = (
      pick: (line: NonNullable<typeof view.evaluation>['lines'][number]) => string | null,
    ) =>
      (view.evaluation?.lines ?? []).reduce((total, line) => total + BigInt(pick(line) ?? 'x'), 0n);
    expect(String(sum((line) => line.copay.cents))).toBe(view.evaluation?.copay.cents);
    expect(String(sum((line) => line.planPayment.cents))).toBe(view.evaluation?.planPayment.cents);
    expect(String(sum((line) => line.allowedCents))).toBe(String(care?.allowedAmount));
    for (const line of view.evaluation?.lines ?? []) {
      expect(line.allowedAmountSource).not.toBe('');
      expect(line.service).toMatch(/^[A-Z][^_]+$/);
      expect(line.accumulators.length).toBeGreaterThan(0);
    }
    expect(view.evaluation?.stamp).toMatchObject({ scenarioId: 'low-use', planYear: 2027 });
  });

  it('gives no amount to a line that is not calculated', () => {
    const { view } = evaluated('unclear-01', 'low-use');
    expect(view.state).not.toBe('KNOWN');
    expect(view.evaluation?.totalHouseholdExpenditure.cents).toBeNull();
    const missing = view.evaluation?.lines.filter(({ copay }) => copay.state !== 'KNOWN') ?? [];
    expect(missing.length).toBeGreaterThan(0);
    for (const line of missing)
      expect(line).toMatchObject({
        planPayment: { cents: null, atLeastCents: null },
        copay: { gaps: [{ explanation: reasonTexts.COMBINATION_UNDEFINED }] },
      });
  });

  it('has a reason and no evaluation for a plan the household may not be shown', () => {
    const { view } = evaluated('lean-05', 'low-use');
    expect(view).toMatchObject({
      state: 'UNSUPPORTED',
      gaps: [{ reason: 'VARIANT_NOT_ELIGIBLE' }],
      excluded: { reason: 'NOT_DECLARED_ELIGIBLE' },
      evaluation: null,
    });
  });
});

describe('one plan, line by line', () => {
  const fields = [
    'deductible',
    'copay',
    'coinsurance',
    'planPayment',
    'qualifying',
    'nonQualifying',
    'nonCovered',
  ] as const;

  it('shows each amount of each service under its own name', () => {
    const { result, view } = evaluated('lean-01', 'high-use');
    const lines = result.evaluation?.care?.lines ?? [];
    const scenario = findScenario('high-use');
    expect(view.evaluation?.lines).toHaveLength(lines.length);
    expect(lines.length).toBeGreaterThan(0);
    for (const [index, line] of lines.entries()) {
      const shown = view.evaluation?.lines[index];
      if (line.result.state !== 'KNOWN') throw new Error('not known');
      for (const field of fields)
        expect(shown?.[field]).toEqual({
          state: 'KNOWN',
          cents: String(line.result[field]),
          atLeastCents: null,
          gaps: [],
        });
      const event = scenario?.events.find(({ id }) => id === line.eventId);
      expect(shown).toMatchObject({
        id: line.id,
        allowedCents: String(line.allowedAmount),
        allowedAmountIsAssumed: event?.provenance.kind !== 'SOURCED',
        allowedAmountSource: event?.provenance.reference,
        accumulators: line.accumulators.map((item) => ({
          limitType: item.limitType,
          scope: item.scope,
          owner: item.owner === 'FAMILY' ? 'FAMILY' : 'MEMBER',
          limitCents: String(item.limit),
          atLeastCents: String(item.atLeast),
          atMostCents: String(item.atMost),
        })),
      });
    }
  });

  it('names services and tells sourced prices from assumed ones', () => {
    const { view } = evaluated('rich-01', 'cms-simple-fracture');
    const lines = view.evaluation?.lines ?? [];
    expect(lines.map(({ service }) => service)).toContain('X-ray');
    expect(lines.map(({ service }) => service)).toContain('Emergency room');
    expect(lines.every(({ allowedAmountIsAssumed }) => !allowedAmountIsAssumed)).toBe(true);
    const own = evaluated('rich-01', 'high-use').view.evaluation?.lines ?? [];
    expect(own.some(({ allowedAmountIsAssumed }) => allowedAmountIsAssumed)).toBe(true);
  });

  it('shows the premium before and after the allowance, and the worst case', () => {
    const { result, view } = evaluated('rich-01', 'no-use');
    const known = (cents: string) => expect.objectContaining({ state: 'KNOWN', cents }) as unknown;
    expect(view.evaluation?.premium).toEqual({
      months: 12,
      grossMonthly: known('60000'),
      allowanceUsedMonthly: known('30000'),
      netMonthly: known('30000'),
      netAnnual: known('360000'),
    });
    const worst = result.evaluation?.worstCase;
    expect(view.evaluation?.worstCase?.exclusions).toEqual(worst?.exclusions);
    expect(view.evaluation?.assumptions.map(({ id }) => id)).toEqual(
      result.evaluation?.assumptions,
    );
    for (const { statement, basis } of view.evaluation?.assumptions ?? [])
      expect(`${statement}${basis}`).toMatch(/\w/);
  });

  it('never shows a premium for a plan without rates', () => {
    const unrated = snapshot(
      plan(everyBenefit('$10.00', 'Not Applicable'), { variantId: 'x-01', rates: [] }),
    );
    const result = evaluateForEmployee(unrated, own, 'x-01', { ...choices, scenarioId: 'no-use' });
    const variant = unrated.variants[0];
    const scenario = findScenario('no-use');
    if (result.status === 'INVALID' || !variant || !scenario) throw new Error('invalid');
    const premiumView = presentEvaluation(result, variant, scenario, 'hash').evaluation?.premium;
    expect(premiumView?.months).toBeNull();
    for (const amount of [premiumView?.grossMonthly, premiumView?.netAnnual]) {
      expect(amount).toMatchObject({ state: 'UNSUPPORTED', cents: null, atLeastCents: null });
      expect(amount?.gaps.length).toBeGreaterThan(0);
    }
  });

  it('counts two plans with the same total as not ordered', () => {
    const scenario = { id: 's' };
    const ranked = [
      { variantId: 'a', rank: 1 },
      { variantId: 'b', rank: 1 },
    ];
    expect(presentReversal({ scenarios: [{ scenario, ranked }] }, 'a', 'b')).toMatchObject({
      reverses: false,
      firstCostsLessIn: [],
      secondCostsLessIn: [],
      notOrderedIn: ['s'],
    });
  });

  it('says which plan costs less, and not the other', () => {
    const ranked = [
      { variantId: 'a', rank: 1 },
      { variantId: 'b', rank: 2 },
    ];
    expect(presentReversal({ scenarios: [{ scenario: { id: 's' }, ranked }] }, 'a', 'b')).toEqual({
      first: 'a',
      second: 'b',
      reverses: false,
      firstCostsLessIn: ['s'],
      secondCostsLessIn: [],
      notOrderedIn: [],
    });
  });

  it('lists plans of the same name by id, whatever the order of the data', () => {
    const twins = ['twin-01', 'twin-00', 'twin-02'].map((variantId) =>
      plan(everyBenefit('$10.00', 'Not Applicable'), {
        variantId,
        name: 'Twin',
        rates: premium('500'),
      }),
    );
    const plansWithTwins = snapshot(...twins, rich);
    const result = compareForEmployee(plansWithTwins, own, choices);
    if (result.status === 'INVALID') throw new Error('invalid');
    const view = presentComparison(result, plansWithTwins, 'hash');
    expect(view.plans.map(({ variantId }) => variantId)).toEqual([
      'rich-01',
      'twin-00',
      'twin-01',
      'twin-02',
    ]);
  });

  it('tells the limits of the family from those of the member', () => {
    const family = { ...own, members: [adult, { ...adult, id: 'spouse', relationship: 'SPOUSE' }] };
    const result = evaluateForEmployee(plans, family as OwnInputs, 'lean-01', {
      ...choices,
      scenarioId: 'low-use',
    });
    const scenario = findScenario('low-use');
    if (result.status === 'INVALID' || !scenario) throw new Error('invalid');
    const owners = presentEvaluation(result, lean, scenario, 'hash').evaluation?.lines.flatMap(
      ({ accumulators }) => accumulators.map(({ owner }) => owner),
    );
    expect(new Set(owners)).toEqual(new Set(['MEMBER', 'FAMILY']));
  });
});
