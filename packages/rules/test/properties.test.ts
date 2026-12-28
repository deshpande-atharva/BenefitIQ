import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resultHash } from '../hash/sha256.ts';
import {
  allocate,
  canonicalize,
  cents,
  compare,
  evaluate,
  round,
  type CareEvent,
  type Household,
  type PlanVariant,
  type RoundingMode,
  type ServiceCategory,
} from '../src/index.ts';
import { computePremium, type MemberPremium } from '../src/premium.ts';
import { simulate } from '../src/simulate.ts';
import { worstCase } from '../src/worst-case.ts';
import {
  adult,
  benefit,
  event,
  household,
  limit,
  member,
  names,
  notCovered,
  numbered,
  plan,
  scenario,
  snapshot,
  standardOnly,
} from './support/fixtures.ts';

const ignore = () => undefined;
const money = (max: number) => fc.integer({ min: 0, max }).map((value) => cents(BigInt(value)));
const dollars = (max: number) => fc.integer({ min: 0, max }).map((value) => `$${String(value)}.00`);

const supportedTerms = fc.oneof(
  fc.constantFrom<[string, string]>(
    ['No Charge', 'No Charge'],
    ['Not Applicable', 'No Charge after deductible'],
  ),
  dollars(800).map((copay): [string, string] => [copay, 'Not Applicable']),
  dollars(800).map((copay): [string, string] => [
    `${copay} Copay after deductible`,
    'Not Applicable',
  ]),
  dollars(800).map((copay): [string, string] => [
    `${copay} Copay with deductible`,
    'Not Applicable',
  ]),
  dollars(800).map((copay): [string, string] => [`${copay} Copay with deductible`, '0.00%']),
  dollars(800).map((copay): [string, string] => [`${copay} Copay per Day`, 'Not Applicable']),
  dollars(800).map((copay): [string, string] => [
    `${copay} Copay per Stay after deductible`,
    'Not Applicable',
  ]),
  fc
    .integer({ min: 1, max: 100 })
    .map((rate): [string, string] => ['Not Applicable', `${String(rate)}.00%`]),
  fc
    .integer({ min: 1, max: 100 })
    .map((rate): [string, string] => [
      'Not Applicable',
      `${String(rate)}.00% Coinsurance after deductible`,
    ]),
);
const unsupportedTerms = fc.constant<[string, string]>(['$50.00', '20.00%']);

const services: Record<string, ServiceCategory> = {
  [names.primaryCare]: 'PRIMARY_CARE_VISIT',
  [names.specialist]: 'SPECIALIST_VISIT',
  [names.inpatient]: 'INPATIENT_STAY',
  [names.imaging]: 'ADVANCED_IMAGING',
  [names.generic]: 'GENERIC_DRUG',
  [names.specialty]: 'SPECIALTY_DRUG',
};
const benefitNames = Object.keys(services);

const planWith = (terms: fc.Arbitrary<[string, string] | null>): fc.Arbitrary<PlanVariant> =>
  fc
    .record({
      terms: fc.array(terms, {
        minLength: benefitNames.length,
        maxLength: benefitNames.length,
      }),
      excluded: fc.array(fc.boolean(), {
        minLength: benefitNames.length,
        maxLength: benefitNames.length,
      }),
      integrated: fc.tuple(fc.boolean(), fc.boolean()),
      embedded: fc.boolean(),
      amounts: fc.array(fc.integer({ min: 0, max: 4000 }), { minLength: 6, maxLength: 6 }),
      freeVisits: fc.integer({ min: 0, max: 3 }),
      copayDays: fc.integer({ min: 0, max: 5 }),
    })
    .map((input) => {
      const [deductibles, moops] = input.integrated;
      const [medical = 0, drug = 0, moop = 0, drugMoop = 0, extra = 0, extraMoop = 0] =
        input.amounts;
      const trio = (
        type: 'DEDUCTIBLE' | 'MOOP',
        scope: 'MEDICAL' | 'DRUG' | 'COMBINED',
        person: number,
        more: number,
      ) => [
        limit(type, 'INDIVIDUAL', String(person), scope),
        limit(type, 'FAMILY_PER_PERSON', input.embedded ? String(person) : null, scope),
        limit(type, 'FAMILY_PER_GROUP', String(person + more), scope),
      ];
      return plan(
        benefitNames.map((name, index) => {
          const pair = input.terms[index];
          return pair
            ? benefit(name, pair[0], pair[1], { excludedFromMoop: input.excluded[index] ?? false })
            : notCovered(name);
        }),
        {
          deductiblesIntegrated: deductibles,
          moopIntegrated: moops,
          limits: [
            ...(deductibles
              ? trio('DEDUCTIBLE', 'COMBINED', medical, extra)
              : [
                  ...trio('DEDUCTIBLE', 'MEDICAL', medical, extra),
                  ...trio('DEDUCTIBLE', 'DRUG', drug, extra),
                ]),
            ...(moops
              ? trio('MOOP', 'COMBINED', moop, extraMoop)
              : [
                  ...trio('MOOP', 'MEDICAL', moop, extraMoop),
                  ...trio('MOOP', 'DRUG', drugMoop, extraMoop),
                ]),
          ],
          modifiers: {
            freePrimaryCareVisits: input.freeVisits,
            primaryCareCopayVisits: 0,
            inpatientCopayMaximumDays: input.copayDays,
            specialtyDrugMaximum: null,
          },
        },
      );
    });

const families: fc.Arbitrary<Household> = fc.constantFrom(
  household(),
  household([adult, member('ben', 'SPOUSE', '1986-06-15')]),
);

const eventsFor = (people: Household): fc.Arbitrary<CareEvent[]> =>
  fc
    .array(
      fc
        .record({
          name: fc.constantFrom(...benefitNames),
          amount: money(600_000),
          units: fc.integer({ min: 1, max: 4 }),
          memberId: fc.constantFrom(...people.members.map((item) => item.id)),
          encounter: fc.option(fc.constantFrom('a', 'b'), { nil: undefined }),
        })
        .map(({ name, amount, units, memberId, encounter }) =>
          event(services[name] ?? 'LABORATORY', '0', {
            allowedAmount: amount,
            units,
            memberId,
            ...(encounter === undefined ? {} : { encounterId: encounter }),
          }),
        ),
      { maxLength: 8 },
    )
    .map(numbered);

const cases = (terms: fc.Arbitrary<[string, string] | null>) =>
  families.chain((people) => fc.tuple(planWith(terms), fc.constant(people), eventsFor(people)));

const mostlySupported = fc.oneof(
  { weight: 8, arbitrary: supportedTerms },
  { weight: 1, arbitrary: unsupportedTerms },
  { weight: 1, arbitrary: fc.constant(null) },
);

describe('accumulators', () => {
  it('never decrease and never pass their limit', async () => {
    await fc.assert(
      fc.property(cases(mostlySupported), ([variant, people, events]) => {
        const last = new Map<string, readonly [bigint, bigint]>();
        for (const line of simulate(variant, people, events, ignore).lines) {
          for (const item of line.accumulators) {
            const key = `${item.limitType}/${item.scope}/${item.owner}`;
            const [low, high] = last.get(key) ?? [0n, 0n];
            expect(item.atLeast).toBeGreaterThanOrEqual(low);
            expect(item.atMost).toBeGreaterThanOrEqual(high);
            expect(item.atLeast).toBeLessThanOrEqual(item.atMost);
            expect(item.atMost).toBeLessThanOrEqual(item.limit);
            last.set(key, [item.atLeast, item.atMost]);
          }
        }
      }),
    );
  });

  it('hold exactly the qualifying cost sharing when every service is known', async () => {
    await fc.assert(
      fc.property(
        cases(fc.oneof(supportedTerms, fc.constant(null))),
        ([variant, people, events]) => {
          const { lines, qualifyingCostSharing } = simulate(variant, people, events, ignore);
          const final = new Map<string, bigint>();
          for (const item of lines.flatMap((line) => line.accumulators)) {
            const shared = people.members.length === 1 || item.owner === 'FAMILY';
            if (item.limitType === 'MOOP' && shared) final.set(item.scope, item.atLeast);
          }
          const accrued = [...final.values()].reduce((sum, value) => sum + value, 0n);
          expect(qualifyingCostSharing).toEqual({ state: 'KNOWN', cents: accrued });
        },
      ),
    );
  });
});

describe('services', () => {
  it('split the allowed amount exactly', async () => {
    await fc.assert(
      fc.property(cases(mostlySupported), ([variant, people, events]) => {
        for (const { result, allowedAmount } of simulate(variant, people, events, ignore).lines) {
          if (result.state !== 'KNOWN') continue;
          const member = result.deductible + result.copay + result.coinsurance;
          expect(member + result.planPayment + result.nonCovered).toBe(allowedAmount);
          expect(result.qualifying + result.nonQualifying).toBe(member);
        }
      }),
    );
  });

  it('that are not known always appear as gaps and never as a known total', async () => {
    await fc.assert(
      fc.property(cases(mostlySupported), ([variant, people, events]) => {
        const result = simulate(variant, people, events, ignore);
        const open = result.lines.filter((line) => line.result.state !== 'KNOWN');
        const amount = result.memberCostSharing;
        if (open.length === 0) expect(amount.state).toBe('KNOWN');
        else {
          if (amount.state === 'KNOWN') throw new Error('A gap was hidden');
          expect(amount.gaps.map((gap) => gap.component).sort()).toEqual(
            open.map((line) => line.id).sort(),
          );
          expect(amount.state === 'PARTIAL').toBe(open.length < result.lines.length);
        }
      }),
    );
  });

  it('after an unsupported one are known only if its real cost could not change them', async () => {
    await fc.assert(
      fc.property(
        cases(supportedTerms),
        fc.nat(benefitNames.length - 1),
        ([variant, people, events], index) => {
          const name = benefitNames[index] ?? '';
          const hidden = benefit(name, '$50.00', '20.00%');
          const guarded: PlanVariant = {
            ...variant,
            benefits: {
              ...variant.benefits,
              [name]: {
                ...hidden,
                excludedFromMoop: variant.benefits[name]?.excludedFromMoop ?? null,
              },
            },
          };
          const actual = simulate(variant, people, events, ignore).lines;
          simulate(guarded, people, events, ignore).lines.forEach((line, position) => {
            if (line.result.state === 'KNOWN')
              expect(line.result).toEqual(actual[position]?.result);
          });
        },
      ),
      { numRuns: 1_000 },
    );
  });
});

describe('totals', () => {
  it('stay within the worst case except for what it excludes', async () => {
    await fc.assert(
      fc.property(cases(supportedTerms), ([variant, people, events]) => {
        const premium = computePremium(variant, people, ignore);
        const { bound } = worstCase(variant, people, premium);
        const { qualifyingCostSharing } = simulate(variant, people, events, ignore);
        if (
          premium.state !== 'KNOWN' ||
          bound.state !== 'KNOWN' ||
          qualifyingCostSharing.state !== 'KNOWN'
        )
          throw new Error('Expected known amounts');
        expect(premium.netAnnual + qualifyingCostSharing.cents).toBeLessThanOrEqual(bound.cents);
      }),
    );
  });

  it('never make a net premium negative, and member parts add up', async () => {
    await fc.assert(
      fc.property(families, money(300_000), (people, monthlyContribution) => {
        const premium = computePremium(plan([]), { ...people, monthlyContribution }, ignore);
        if (premium.state !== 'KNOWN') throw new Error('Expected a known premium');
        const sum = (pick: (item: MemberPremium) => bigint) =>
          premium.members.reduce((total, item) => total + pick(item), 0n);
        expect(premium.netMonthly).toBeGreaterThanOrEqual(0n);
        expect(sum((item) => item.contributionMonthly)).toBe(premium.contributionMonthly);
        expect(sum((item) => item.netMonthly)).toBe(premium.netMonthly);
        expect(premium.contributionMonthly + premium.unusedContributionMonthly).toBe(
          monthlyContribution,
        );
      }),
    );
  });

  it('rank only plans whose total is known', async () => {
    await fc.assert(
      fc.property(
        fc.array(planWith(mostlySupported), { minLength: 2, maxLength: 5 }),
        eventsFor(household()),
        (variants, events) => {
          const offered = snapshot(
            ...variants.map((variant, index) => ({
              ...variant,
              variantId: `9000${String(index)}ZZ0010001-01`,
            })),
          );
          const care = { ...scenario('care'), events };
          const result = compare({
            snapshot: offered,
            household: household(),
            eligibility: standardOnly,
            scenarios: [care],
          });
          if (result.status !== 'COMPARED') throw new Error('Expected a comparison');
          const [ranking] = result.scenarios;
          for (const { variantId } of offered.variants) {
            const single = evaluate({
              snapshot: offered,
              countyFips: '99001',
              variantId,
              household: household(),
              scenario: care,
            });
            if (single.status !== 'EVALUATED') throw new Error('Expected an evaluation');
            const ranked = ranking?.ranked.find((item) => item.variantId === variantId);
            const unranked = ranking?.unranked.find((item) => item.variantId === variantId);
            if (single.totalHouseholdExpenditure.state === 'KNOWN') {
              expect(ranked?.totalCents).toBe(single.totalHouseholdExpenditure.cents);
              expect(unranked).toBeUndefined();
            } else {
              expect(ranked).toBeUndefined();
              expect(unranked?.state).toBe(single.totalHouseholdExpenditure.state);
            }
          }
          const totals = ranking?.ranked.map((item) => item.totalCents) ?? [];
          expect(totals).toEqual(totals.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
        },
      ),
      { numRuns: 50 },
    );
  });
});

/** Rebuilds every object with its keys in reverse order. */
function reversed<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => reversed(item)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, item]) => [key, reversed<unknown>(item)]),
  ) as T;
}

describe('determinism', () => {
  it('gives the same bytes and hash for the same input, whatever its key order', async () => {
    await fc.assert(
      fc.property(cases(mostlySupported), async ([variant, people, events]) => {
        const input = {
          snapshot: snapshot(variant),
          countyFips: '99001',
          variantId: variant.variantId,
          household: people,
          scenario: {
            ...scenario('care'),
            events: events.filter((item) => item.memberId === 'ana'),
          },
        };
        const first = evaluate(input);
        const second = evaluate(reversed(input));
        expect(canonicalize(second)).toBe(canonicalize(first));
        expect(await resultHash(second)).toBe(await resultHash(first));
      }),
    );
  });

  it('does not depend on the order in which events are listed', async () => {
    await fc.assert(
      fc.property(cases(mostlySupported), ([variant, people, events]) => {
        expect(canonicalize(simulate(variant, people, events.toReversed(), ignore))).toBe(
          canonicalize(simulate(variant, people, events, ignore)),
        );
      }),
    );
  });
});

describe('exact arithmetic', () => {
  it('allocates every cent, within one cent of each exact share', async () => {
    await fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.array(fc.bigInt({ min: 0n, max: 10n ** 9n }), { minLength: 1, maxLength: 12 }),
        (total, weights) => {
          const sum = weights.reduce((running, weight) => running + weight, 0n);
          fc.pre(sum > 0n);
          const parts = allocate(cents(total), weights);
          expect(parts.reduce((running, part) => running + part, 0n)).toBe(total);
          parts.forEach((part, index) => {
            const distance = part * sum - total * (weights[index] ?? 0n);
            expect(distance < 0n ? -distance : distance).toBeLessThan(sum);
          });
        },
      ),
    );
  });

  it('rounds to a multiple of the unit, on the side the mode declares', async () => {
    const modes: RoundingMode[] = ['HALF_UP', 'HALF_EVEN', 'DOWN', 'FLOOR', 'CEILING'];
    await fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.bigInt({ min: 1n, max: 10n ** 6n }),
        fc.bigInt({ min: 1n, max: 10_000n }),
        fc.constantFrom(...modes),
        (numerator, denominator, unit, mode) => {
          const result = round({ numerator, denominator }, mode, unit);
          const error = result * denominator - numerator;
          const step = unit * denominator;
          expect(result % unit).toBe(0n);
          if (mode === 'DOWN' || mode === 'FLOOR') expect(error <= 0n && -error < step).toBe(true);
          else if (mode === 'CEILING') expect(error >= 0n && error < step).toBe(true);
          else expect(2n * (error < 0n ? -error : error) <= step).toBe(true);
        },
      ),
    );
  });
});
