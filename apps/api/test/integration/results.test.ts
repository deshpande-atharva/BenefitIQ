import {
  createKysely,
  createOwnerPool,
  loadMigrationConfig,
  loadRuntimeConfig,
  migrateToLatest,
} from '@benefitiq/database';
import { hasTenant, openRuntimeDatabase, type RuntimeDatabase } from '@benefitiq/database/runtime';
import { seed, seedTenants, unassignedUser } from '@benefitiq/database/seed';
import { loadInventedPlans, startDatabase } from '@benefitiq/database/testing';
import {
  assessEmployer,
  compareForEmployee,
  employeeTest,
  employerRecordOf,
  evaluateForEmployee,
  fromExactJson,
  netCostOf,
  offerIn,
  ownInputs,
  scenarioLibrary,
  type ComparisonChoices,
  type OwnInputs,
  type PlanSnapshot,
} from '@benefitiq/rules';
import { resultHash } from '@benefitiq/rules/hash';
import { presentComparison } from '@benefitiq/rules/present';
import {
  keysOf,
  signInForTokens,
  startIdentityProvider,
  testAudience,
} from '@benefitiq/test-support';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createTokenVerifier } from '../../src/authentication.ts';
import type {
  ClassSummary,
  MyAffordability,
  MyComparison,
  MyComparisonData,
  MyHouseholdUpdate,
  MyNetCost,
  MyOffer,
  MyPlanDetail,
  PublishedPolicy,
  Reversal,
  WorkforceSafeHarbors,
} from '../../src/graphql/generated.ts';
import { createApiSchema } from '../../src/graphql/handler.ts';
import { encodeId } from '../../src/graphql/ids.ts';
import { readTrustedOperations } from '../../src/graphql/trusted-operations.ts';
import { createLogger } from '../../src/logger.ts';
import { listen, postGraphql } from '../server.ts';

const [prairie, harbor] = seedTenants;
const month = '2027-01-01';
const scenarioIds = scenarioLibrary.map(({ id }) => id);
const cleanups: (() => Promise<unknown>)[] = [];
const tokens = new Map<string, string>();
/** Queries of each request, by the request id that the answer names. */
const queriesOf = new Map<string, number>();

let database: RuntimeDatabase;
let issuer: string;
let url: string;
/** Also takes operations that are not listed, as in development. */
let openUrl: string;

const trusted = readTrustedOperations();
/** The hash of a listed operation, which is all that the web app sends. */
const hashOf = (operation: string): string => {
  const found = [...trusted].find(([, text]) =>
    new RegExp(`(?:query|mutation) ${operation}\\b`).test(text),
  );
  if (!found) throw new Error(`${operation} is not listed`);
  return found[0];
};

const bearer = (username: string | null): Record<string, string> =>
  username === null ? {} : { authorization: `Bearer ${tokens.get(username) ?? ''}` };

const run = (username: string | null, operation: string, variables: Record<string, unknown> = {}) =>
  postGraphql(
    url,
    {
      extensions: { persistedQuery: { version: 1, sha256Hash: hashOf(operation) } },
      variables,
    },
    bearer(username),
  );
type Answer = Awaited<ReturnType<typeof run>>;

async function read<T>(
  username: string,
  operation: string,
  field: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const { body } = await run(username, operation, variables);
  expect(body.errors).toBeUndefined();
  return body.data?.[field] as T;
}

const codes = ({ body }: Answer) => body.errors?.map(({ extensions }) => extensions?.code);
const queries = (answer: Answer) => queriesOf.get(answer.headers.get('x-request-id') ?? '');

const choices = (changes: Partial<ComparisonChoices> = {}): ComparisonChoices => ({
  scenarioIds,
  multiplier: '1/1',
  decision: 'ACCEPTED',
  variation: null,
  ...changes,
});
const input = (changes: Partial<ComparisonChoices> = {}) => ({ month, ...choices(changes) });

const safeHarborChoices = {
  month,
  locationBases: ['RESIDENCE', 'PRIMARY_WORKSITE'],
  proxies: ['FORM_W2_WAGES', 'RATE_OF_PAY', 'FEDERAL_POVERTY_LINE'],
};

/** The variables of every operation that needs some. */
const operations = {
  employee: {
    OwnRecord: {},
    Offer: { planYear: 2027, month },
    ComparisonOptions: {},
    Comparison: { input: input() },
    ComparisonHash: { input: input() },
    ReversalOfTwo: { input: input(), first: 'a', second: 'b' },
    ComparisonData: { month },
    PlanDetail: {
      variantId: '90001WI0010002-01',
      input: { month, scenarioId: scenarioIds[0] },
      netCost: { month, variantId: '90001WI0010002-01' },
    },
    UpdateHousehold: {
      input: { from: month, annualIncomeCents: '1', usesTobacco: false, dependents: [] },
    },
  },
  employer: {
    PublishedPolicy: { planYear: 2027 },
    SafeHarbors: safeHarborChoices,
    ClassSummary: { month },
  },
} as const;

const employers = ['admin', 'approver', 'viewer'] as const;

beforeAll(async () => {
  const [idp, postgres] = await Promise.all([startIdentityProvider(), startDatabase()]);
  issuer = idp.issuer;
  cleanups.push(() => idp.stop(), postgres.stop);
  const owner = createKysely(createOwnerPool(loadMigrationConfig(postgres.env)));
  cleanups.push(() => owner.destroy());
  await migrateToLatest(owner);
  await seed(owner, idp.issuer);
  await loadInventedPlans(postgres.env);

  database = openRuntimeDatabase(loadRuntimeConfig(postgres.env), {
    onIdleError: () => undefined,
    maximumConnections: 1,
  });
  cleanups.push(() => database.close());
  const start = async (allowOthers: boolean) => {
    const server = await listen(
      createApp({
        config: { NODE_ENV: 'production' },
        logger: createLogger('debug', {
          write: (line) => {
            const entry = JSON.parse(line) as { requestId?: string; queries?: number };
            if (entry.requestId && entry.queries !== undefined)
              queriesOf.set(entry.requestId, entry.queries);
          },
        }),
        database,
        verifyToken: createTokenVerifier({
          OIDC_ISSUER: idp.issuer,
          OIDC_JWKS_URI: keysOf(idp.issuer),
          OIDC_AUDIENCE: testAudience,
        }),
        api: createApiSchema({ name: 'benefitiq-api', version: '0.0.0' }),
        operations: { trusted, allowOthers },
      }),
    );
    cleanups.push(server.close);
    return server.url;
  };
  url = await start(false);
  openUrl = await start(true);
  await Promise.all(
    [...prairie.users, ...harbor.users, unassignedUser].map(async ({ username }) => {
      const { access_token: token } = await signInForTokens(idp.issuer, username);
      tokens.set(username.replace('@example.test', ''), token);
    }),
  );
}, 300_000);

afterAll(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
});

/** The same results from the engine alone, from the data that was seeded. */
async function engineFor(tenant: (typeof seedTenants)[number], place: number, at = month) {
  const user = tenant.users.filter(({ role }) => role === 'EMPLOYEE')[place];
  const found = tenant.employees.find(({ recordId }) => recordId === user?.employeeId);
  if (!found) throw new Error('No such employee');
  const employee = { ...found, id: found.recordId };
  const site = {
    planYearStartsOn: tenant.policy.terms.planYearStartsOn,
    worksites: tenant.worksites,
  };
  const offer = offerIn(tenant.policy.policy, employerRecordOf(employee), site, at)?.offer;
  const countyFips = employee.residence.findLast(({ from }) => from <= at)?.value.countyFips;
  const snapshot = await database.plans.snapshot(2027, countyFips ?? '');
  if (!offer || !snapshot) throw new Error('The employee has no offer or no plans');
  const test = employeeTest(offer, employee, 'UNDECIDED', snapshot);
  return { employee, offer, snapshot, test, own: ownInputs(offer, employee, test) };
}

describe('operations that a caller may run', () => {
  it('refuses any text, and a hash that is not listed', async () => {
    const text = '{ serviceInfo { name } }';
    const sent = await postGraphql(url, { query: text });
    expect(sent.body.data).toBeUndefined();
    expect(sent.body.errors?.[0]?.message).toBe('PersistedQueryOnly');
    const unknown = await postGraphql(url, {
      extensions: {
        persistedQuery: {
          version: 1,
          sha256Hash: createHash('sha256').update(text).digest('hex'),
        },
      },
    });
    expect(unknown.body.data).toBeUndefined();
    expect(unknown.body.errors?.[0]?.message).toBe('PersistedQueryNotFound');
    // A listed hash does not carry another text with it.
    const both = await postGraphql(url, {
      query: text,
      extensions: { persistedQuery: { version: 1, sha256Hash: hashOf('Viewer') } },
    });
    expect(both.body.data).toBeUndefined();
  });

  it.each(['prairie', 'harbor'].flatMap((key) => employers.map((role) => `${key}.${role}`)))(
    'refuses %s every operation of employees',
    async (username) => {
      for (const [operation, variables] of Object.entries(operations.employee)) {
        const answer = await run(username, operation, variables);
        expect([operation, new Set(codes(answer))]).toEqual([operation, new Set(['FORBIDDEN'])]);
        expect(Object.values(answer.body.data ?? {}).every((value) => value === null)).toBe(true);
      }
    },
  );

  it('refuses employees every operation of employers', async () => {
    for (const username of ['prairie.employee1', 'harbor.employee2'])
      for (const [operation, variables] of Object.entries(operations.employer)) {
        const answer = await run(username, operation, variables);
        expect([operation, codes(answer)]).toEqual([operation, ['FORBIDDEN']]);
        expect(Object.values(answer.body.data ?? {}).every((value) => value === null)).toBe(true);
      }
  });

  it('refuses everything to a user without an employer and to a caller who is not signed in', async () => {
    const all = { ...operations.employee, ...operations.employer };
    for (const [operation, variables] of Object.entries(all)) {
      expect(new Set(codes(await run('unassigned', operation, variables)))).toEqual(
        new Set(['FORBIDDEN']),
      );
      expect(new Set(codes(await run(null, operation, variables)))).toEqual(
        new Set(['UNAUTHENTICATED']),
      );
    }
  });
});

describe.each([
  ['prairie', prairie],
  ['harbor', harbor],
] as const)('results of the employees of %s', (key, tenant) => {
  it.each([0, 1, 2])('equal those of the engine for employee %i', async (place) => {
    const username = `${key}.employee${String(place + 1)}`;
    const { employee, offer, snapshot, test, own } = await engineFor(tenant, place);

    const shown = await read<MyOffer>(username, 'Offer', 'myOffer', { planYear: 2027, month });
    expect(shown).toMatchObject({
      state: 'OFFERED',
      selfOnlyMonthly: String(offer.selfOnlyMonthly),
      householdMonthly: String(offer.householdMonthly),
      age: offer.member.age,
      dependentCount: offer.member.dependents,
      policy: { version: 1, planYearStartsOn: '2027-01-01' },
    });

    if (test.status === 'INVALID' || test.outcome.state !== 'KNOWN')
      throw new Error('The seeded employee has no result');
    const affordability = await read<MyAffordability>(username, 'Offer', 'myAffordability', {
      planYear: 2027,
      month,
    });
    expect(affordability).toMatchObject({
      testType: test.testType,
      state: 'KNOWN',
      affordable: test.outcome.affordableForEmployee,
      lcspMonthly: String(test.outcome.lcspMonthly),
      requiredContributionMonthly: String(test.outcome.requiredContributionMonthly),
      highestAffordableMonthly: String(test.outcome.highestPassingContributionMonthly),
      consequence: test.consequence,
      premiumTaxCredit: {
        state: 'UNSUPPORTED',
        cents: null,
        gaps: [{ reason: 'PTC_ESTIMATE_NOT_MODELED' }],
      },
      stamp: { engineVersion: test.stamp.engineVersion, lcsp: { label: test.stamp.lcsp?.label } },
    });

    for (const changes of [
      {},
      { multiplier: '3/2', scenarioIds: scenarioIds.slice(0, 2) },
      { decision: 'OPTED_OUT' },
    ] as const) {
      const result = compareForEmployee(snapshot, own, choices(changes));
      if (result.status === 'INVALID') throw new Error('The comparison is invalid');
      const comparison = await read<MyComparison>(username, 'Comparison', 'myComparison', {
        input: input(changes),
      });
      const hash = await resultHash(result);
      const { policy, ...rest } = comparison;
      expect(rest).toEqual(presentComparison(result, snapshot, hash));
      expect(policy?.version).toBe(1);
    }

    const variantId = '90001WI0010002-01';
    const scenarioId = scenarioIds[1] ?? '';
    const answer = await run(username, 'PlanDetail', {
      variantId,
      input: { month, scenarioId },
      netCost: { month, variantId, decision: 'OPTED_OUT' },
    });
    const detail = answer.body.data?.myPlanDetail as MyPlanDetail;
    const evaluated = evaluateForEmployee(snapshot, own, variantId, {
      ...choices(),
      scenarioId,
    });
    if (evaluated.status === 'INVALID') throw new Error('The evaluation is invalid');
    const total = evaluated.evaluation?.totalHouseholdExpenditure;
    expect(detail.evaluation?.totalHouseholdExpenditure.cents).toBe(
      total?.state === 'KNOWN' ? String(total.cents) : null,
    );
    expect(detail.evaluation?.lines).toHaveLength(evaluated.evaluation?.care?.lines.length ?? -1);

    const net = netCostOf(
      offer,
      employee,
      { variantId, variation: null, decision: 'OPTED_OUT' },
      test,
      snapshot,
    );
    if (net.status === 'INVALID') throw new Error('The net cost is invalid');
    expect(answer.body.data?.myNetCost as MyNetCost).toMatchObject({
      testType: 'ILLUSTRATIVE_NET_COST',
      netMonthly: {
        state: net.netMonthly.state,
        cents: net.netMonthly.state === 'KNOWN' ? String(net.netMonthly.cents) : null,
      },
    });
  });
});

describe('the employee comparison', () => {
  it('gives the browser data from which it reaches the same hash', async () => {
    const { data } = await read<MyComparisonData>(
      'prairie.employee2',
      'ComparisonData',
      'myComparisonData',
      { month },
    );
    const { snapshot, own } = fromExactJson(data ?? '') as {
      snapshot: PlanSnapshot;
      own: OwnInputs;
    };
    for (const changes of [
      {},
      { multiplier: '1/2' },
      { decision: 'OPTED_OUT', variation: 'SILVER_87' },
      { variation: 'ZERO_COST_SHARING', scenarioIds: scenarioIds.slice(3) },
    ] as const) {
      const { resultHash: served } = await read<MyComparison>(
        'prairie.employee2',
        'ComparisonHash',
        'myComparison',
        { input: input(changes) },
      );
      expect(served).toBe(await resultHash(compareForEmployee(snapshot, own, choices(changes))));
    }
  });

  it('ranks known totals only and explains the rest', async () => {
    const comparison = await read<MyComparison>('prairie.employee1', 'Comparison', 'myComparison', {
      input: input(),
    });
    expect(comparison.scenarios).toHaveLength(scenarioIds.length);
    const unranked = comparison.scenarios.flatMap((scenario) => scenario.unranked);
    expect(unranked.length).toBeGreaterThan(0);
    for (const plan of unranked) {
      expect(plan.state).not.toBe('KNOWN');
      expect(plan.gaps[0]?.explanation).not.toBe('');
    }
    expect(comparison.excluded.length).toBeGreaterThan(0);
    for (const { source, statement } of comparison.excluded)
      expect([source, statement]).not.toContain('');
    for (const { worstCase } of comparison.plans)
      expect(worstCase.exclusions.length).toBeGreaterThan(0);
  });

  it('describes a reversal the same way for either order of the two plans', async () => {
    const { plans, reversalCount } = await read<MyComparison>(
      'prairie.employee1',
      'Comparison',
      'myComparison',
      { input: input() },
    );
    expect(reversalCount).toBeGreaterThan(0);
    const ids = plans.map(({ variantId }) => variantId);
    let reversals = 0;
    for (const [index, first] of ids.entries())
      for (const second of ids.slice(index + 1)) {
        const [one, other] = await Promise.all(
          [
            { first, second },
            { first: second, second: first },
          ].map((pair) =>
            read<Reversal>('prairie.employee1', 'ReversalOfTwo', 'myReversal', {
              input: input(),
              ...pair,
            }),
          ),
        );
        expect(one?.firstCostsLessIn).toEqual(other?.secondCostsLessIn);
        expect(one?.secondCostsLessIn).toEqual(other?.firstCostsLessIn);
        if (one?.reverses) reversals += 1;
      }
    expect(reversals).toBe(reversalCount);
    const same = await run('prairie.employee1', 'ReversalOfTwo', {
      input: input(),
      first: ids[0],
      second: ids[0],
    });
    expect(same.body.data).toEqual({ myReversal: null });
  });

  it('refuses totals and results in a request, and ignores variables it does not declare', async () => {
    const forged = await run('prairie.employee1', 'Comparison', {
      input: { ...input(), monthlyAllowance: '999999', totalCents: '1' },
    });
    expect(forged.body.data).toBeUndefined();
    expect(forged.body.errors?.[0]?.message).toContain('unknown field "monthlyAllowance"');
    const plain = await run('prairie.employee1', 'ComparisonHash', { input: input() });
    const extra = await run('prairie.employee1', 'ComparisonHash', {
      input: input(),
      resultHash: '0'.repeat(64),
      household: { annualIncomeCents: '1' },
    });
    expect(extra.body).toEqual(plain.body);
  });

  it.each([
    [{ multiplier: '2/3' }, 'multiplier'],
    [{ scenarioIds: [] }, 'scenarioIds'],
    [{ scenarioIds: ['made-up'] }, 'made-up'],
    [{ month: '2027-01-15' }, 'month'],
    [{ month: 'soon' }, 'month'],
  ])('names the choice that is wrong in %j', async (changes, text) => {
    const answer = await run('prairie.employee1', 'ComparisonHash', {
      input: { ...input(), ...changes },
    });
    expect(codes(answer)).toEqual(['BAD_USER_INPUT']);
    expect(answer.body.errors?.[0]?.message).toContain(text);
  });

  it('is unknown, with a reason, when there are no terms for the month', async () => {
    const later = { ...input(), month: '2031-05-01' };
    const comparison = await read<MyComparison>('prairie.employee1', 'Comparison', 'myComparison', {
      input: later,
    });
    expect(comparison).toMatchObject({
      state: 'UNKNOWN',
      gaps: [{ reason: 'NO_PUBLISHED_POLICY' }],
      resultHash: null,
      plans: [],
    });
    const answer = await run('prairie.employee1', 'Offer', { planYear: 2031, month: later.month });
    expect(answer.body.data).toMatchObject({
      myOffer: { state: 'NO_PUBLISHED_POLICY', selfOnlyMonthly: null },
      myAffordability: { state: 'UNKNOWN', affordable: null },
    });
  });

  it('finds no detail for a plan that does not exist', async () => {
    const answer = await run('prairie.employee1', 'PlanDetail', {
      variantId: 'none',
      input: { month, scenarioId: scenarioIds[0] },
      netCost: { month, variantId: 'none' },
    });
    expect(answer.body.data?.myPlanDetail).toBeNull();
    expect((answer.body.data?.myNetCost as MyNetCost).netMonthly.state).not.toBe('KNOWN');
  });
});

describe('the household editor', () => {
  const household = {
    from: '2027-03-01',
    annualIncomeCents: '3000000',
    usesTobacco: true,
    dependents: [{ relationship: 'SPOUSE', dateOfBirth: '1990-05-06', usesTobacco: false }],
  };
  const update = (username: string, changes: Record<string, unknown> = {}) =>
    read<MyHouseholdUpdate>(username, 'UpdateHousehold', 'updateMyHousehold', {
      input: { ...household, ...changes },
    });

  it('saves for the employee alone, keeps earlier months, recalculates and records it', async () => {
    const username = 'prairie.employee3';
    const others = () =>
      Promise.all(
        ['prairie.employee1', 'harbor.employee3'].map((other) => read(other, 'OwnRecord', 'me')),
      );
    const before = await others();
    const january = await read<MyComparison>(username, 'ComparisonHash', 'myComparison', {
      input: input(),
    });
    const answer = await run(username, 'UpdateHousehold', { input: household });
    const saved = answer.body.data?.updateMyHousehold as MyHouseholdUpdate;
    expect(saved).toMatchObject({ saved: true, problems: [] });
    expect(saved.private.householdIncome.at(-1)).toEqual({ from: '2027-03-01', cents: '3000000' });
    expect(saved.private.householdIncome.length).toBeGreaterThan(1);
    expect(saved.private.householdMembers.at(-1)?.members).toMatchObject([
      { relationship: 'SELF', usesTobacco: true },
      { relationship: 'SPOUSE', dateOfBirth: '1990-05-06' },
    ]);
    expect(saved.affordability.stamp?.effectiveFrom).toBe('2027-03-01');
    const again = await read<MyAffordability>(username, 'Offer', 'myAffordability', {
      planYear: 2027,
      month: '2027-03-01',
    });
    expect(again).toEqual(saved.affordability);
    expect(
      await read<MyComparison>(username, 'ComparisonHash', 'myComparison', { input: input() }),
    ).toEqual(january);
    expect(await others()).toEqual(before);

    const user = prairie.users.find((item) => item.username.startsWith(username));
    const admin = prairie.users[0];
    for (const [reader, expected] of [
      [user, 1],
      [admin, 1],
      [harbor.users[0], 0],
    ] as const) {
      const principal = await database.resolvePrincipal({
        issuer,
        subject: reader?.subject ?? '',
      });
      if (!principal || !hasTenant(principal)) throw new Error('No membership');
      const events = await database.withTenant(principal, (trx) =>
        trx
          .selectFrom('app.audit_event')
          .select(['actor_user_id', 'entity_type', 'entity_id', 'request_id'])
          .where('action', '=', 'UPDATE_HOUSEHOLD')
          .execute(),
      );
      expect(events).toHaveLength(expected);
      for (const event of events)
        expect(event).toEqual({
          actor_user_id: user?.id,
          entity_type: 'EMPLOYEE',
          entity_id: user?.employeeId,
          request_id: answer.headers.get('x-request-id'),
        });
    }
  });

  it.each([
    [{ annualIncomeCents: '-5' }, 'annualIncomeCents'],
    [{ annualIncomeCents: '1000000001' }, 'annualIncomeCents'],
    [{ annualIncomeCents: '12.50' }, 'annualIncomeCents'],
    [
      { dependents: [{ relationship: 'CHILD', dateOfBirth: '2027-02-30', usesTobacco: false }] },
      'dependents.0.dateOfBirth',
    ],
    [
      { dependents: [{ relationship: 'CHILD', dateOfBirth: '2030-01-01', usesTobacco: false }] },
      'dependents.0.dateOfBirth',
    ],
    [{ dependents: [household.dependents[0], household.dependents[0]] }, 'dependents'],
    [
      {
        dependents: Array.from({ length: 30 }, () => ({
          ...household.dependents[0],
          relationship: 'CHILD',
        })),
      },
      'dependents',
    ],
  ])('saves nothing for %j', async (changes, path) => {
    const before = await read('harbor.employee1', 'OwnRecord', 'me');
    const answer = await update('harbor.employee1', changes);
    expect(answer.saved).toBe(false);
    expect(answer.problems.map((problem) => problem.path)).toContain(path);
    expect(await read('harbor.employee1', 'OwnRecord', 'me')).toEqual(before);
  });

  it('refuses a day inside a month, a birth date for the employee and another employee', async () => {
    const day = await run('harbor.employee1', 'UpdateHousehold', {
      input: { ...household, from: '2027-03-02' },
    });
    expect(codes(day)).toEqual(['BAD_USER_INPUT']);
    for (const extra of [
      { dateOfBirth: '1980-01-01' },
      { employeeId: harbor.users[4]?.employeeId },
    ]) {
      const answer = await run('harbor.employee1', 'UpdateHousehold', {
        input: { ...household, ...extra },
      });
      expect(answer.body.data).toBeUndefined();
    }
  });
});

describe.each([
  ['prairie', prairie],
  ['harbor', harbor],
] as const)('the employer views of %s', (key, tenant) => {
  const engine = async () => {
    const employees = tenant.employees.map((employee) =>
      employerRecordOf({ ...employee, id: employee.recordId }),
    );
    const result = assessEmployer({
      employer: { ...tenant.policy.terms, worksites: tenant.worksites, employees },
      policies: [{ from: tenant.policy.terms.planYearStartsOn, value: tenant.policy.policy }],
      monthStartsOn: month,
      lookBack: tenant.policy.lookBack,
      locationBases: ['RESIDENCE', 'PRIMARY_WORKSITE'],
      tables: await database.plans.lcspTables(['55025', '55027', '55047', '55105']),
    });
    if (result.status === 'INVALID') throw new Error('The employer is invalid');
    return result;
  };

  it.each(employers)('show the %s the terms and their check', async (role) => {
    const policy = await read<PublishedPolicy>(
      `${key}.${role}`,
      'PublishedPolicy',
      'publishedPolicy',
      {
        planYear: 2027,
      },
    );
    expect(policy.stamp).toMatchObject({ version: 1, planYearStartsOn: '2027-01-01' });
    expect(policy.classes.map(({ name }) => name)).toEqual(
      tenant.policy.policy.classes.map(({ name }) => name),
    );
    expect(policy.validation).toMatchObject({
      state: 'KNOWN',
      publishable: true,
      violations: [],
      problems: [],
    });
    expect(policy.validation.rules.length).toBeGreaterThan(5);
    for (const { source } of policy.classes.flatMap(({ criteria }) => criteria))
      expect(source).toMatch(/^26 CFR 54\.9802-4\(d\)\(2\)/);
  });

  it('show the results of the engine side by side', async () => {
    const view = await read<WorkforceSafeHarbors>(
      `${key}.viewer`,
      'SafeHarbors',
      'workforceSafeHarbors',
      safeHarborChoices,
    );
    const { employees } = await engine();
    expect(view.rows).toHaveLength(employees.length);
    expect(view.notice).toContain('does not show that the offer is unaffordable');
    const states = new Set<string>();
    for (const assessed of employees) {
      const row = view.rows.find(
        (item) =>
          (item.employee as unknown as { id: string }).id ===
          encodeId('employee', assessed.employeeId),
      );
      expect(row?.selfOnlyMonthly ?? null).toBe(
        assessed.offer ? String(assessed.offer.selfOnlyMonthly) : null,
      );
      const expected = (assessed.offer?.employerSafeHarbors ?? []).map((result) => {
        if (result.status === 'INVALID') return null;
        const { outcome, stamp } = result;
        return {
          proxy: stamp.safeHarbor.proxy.replace(/_(HOURLY|SALARIED)$/, ''),
          state:
            outcome.state === 'KNOWN' ? (outcome.safeHarborMet ? 'MET' : 'NOT_MET') : outcome.state,
          requiredContributionMonthly:
            outcome.state === 'KNOWN' ? String(outcome.requiredContributionMonthly) : null,
          basis: stamp.location.basis,
          table: stamp.lcsp?.kind === 'OFFICIAL_EMPLOYER_TABLE' ? stamp.lcsp.tableVersionId : null,
        };
      });
      expect(
        row?.results.map((result) => ({
          proxy: result.proxy,
          state: result.state,
          requiredContributionMonthly: result.requiredContributionMonthly,
          basis: result.stamp?.location.basis,
          table: result.stamp?.lcsp?.tableVersionId ?? null,
        })),
      ).toEqual(expected);
      for (const result of row?.results ?? []) states.add(result.state);
    }
    expect([...states].sort()).toEqual(['MET', 'NOT_APPLICABLE', 'NOT_MET', 'UNSUPPORTED']);
  });

  it('count every offered employee once for each safe harbor and location', async () => {
    const summary = await read<ClassSummary>(`${key}.approver`, 'ClassSummary', 'classSummary', {
      month,
    });
    expect(summary.classes.reduce((sum, { employees }) => sum + employees, 0)).toBe(
      tenant.employees.length,
    );
    for (const { offered, counts } of summary.classes) {
      expect(counts).toHaveLength(6);
      for (const { met, notMet, notApplicable, unknown } of counts)
        expect(met + notMet + notApplicable + unknown).toBe(offered);
    }
  });

  it('name no plan, issuer, household or tax credit result', async () => {
    for (const [operation, variables] of Object.entries(operations.employer)) {
      const text = JSON.stringify((await run(`${key}.admin`, operation, variables)).body);
      expect(text).not.toMatch(/\d{5}WI\d{7}|issuer|household|premium tax credit|scenario/i);
    }
  });
});

describe('employer inputs', () => {
  it('gives no row for an employee of another employer or an id that is made up', async () => {
    const text = `query ($ids: [ID!]) {
      workforceSafeHarbors(month: "${month}", employeeIds: $ids) { rows { employee { id } } }
    }`;
    const own = encodeId('employee', prairie.employees[3]?.recordId ?? '');
    const answer = await postGraphql(
      openUrl,
      {
        query: text,
        variables: {
          ids: [
            own,
            encodeId('employee', harbor.employees[3]?.recordId ?? ''),
            harbor.employees[4]?.recordId,
            'made-up',
          ],
        },
      },
      bearer('prairie.admin'),
    );
    expect(answer.body).toEqual({
      data: { workforceSafeHarbors: { rows: [{ employee: { id: own } }] } },
    });
  });

  it('has no terms or results for another year', async () => {
    expect((await run('prairie.admin', 'PublishedPolicy', { planYear: 2031 })).body.data).toEqual({
      publishedPolicy: null,
    });
    const view = await read<WorkforceSafeHarbors>(
      'prairie.admin',
      'SafeHarbors',
      'workforceSafeHarbors',
      { ...safeHarborChoices, month: '2031-01-01' },
    );
    expect(view).toMatchObject({
      state: 'UNKNOWN',
      gaps: [{ reason: 'NO_PUBLISHED_POLICY' }],
      rows: [],
    });
  });
});

describe('database queries', () => {
  // The first request of a kind may also read a snapshot, which later ones find in memory.
  // The employer has 42 employees, so a read for each row would show at once.
  it.each([
    [
      'prairie.employee1',
      operations.employee,
      {
        OwnRecord: 5,
        Offer: 22,
        ComparisonOptions: 0,
        Comparison: 17,
        ComparisonHash: 17,
        ReversalOfTwo: 17,
        ComparisonData: 17,
        PlanDetail: 22,
      },
    ],
    [
      'prairie.admin',
      operations.employer,
      { PublishedPolicy: 15, SafeHarbors: 17, ClassSummary: 17 },
    ],
  ] as const)('stay few for each operation of %s', async (username, listed, expected) => {
    const counted: Record<string, number | undefined> = {};
    for (const [operation, variables] of Object.entries(listed)) {
      if (operation === 'UpdateHousehold') continue;
      await run(username, operation, variables);
      counted[operation] = queries(await run(username, operation, variables));
    }
    expect(counted).toEqual(expected);
  });
});
