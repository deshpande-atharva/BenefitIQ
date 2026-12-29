import { createSchema } from 'graphql-yoga';
import { parse, validate } from 'graphql';
import { describe, expect, it } from 'vitest';
import { enforceAccess } from '../../src/graphql/access.ts';
import type { RequestContext } from '../../src/graphql/context.ts';
import { createApiSchema } from '../../src/graphql/handler.ts';
import { decodeId, encodeId } from '../../src/graphql/ids.ts';
import { limitQueries } from '../../src/graphql/limits.ts';

const service = { name: 'benefitiq-api', version: '0.0.0' };
const employers = ['EMPLOYER_ADMIN', 'EMPLOYER_APPROVER', 'EMPLOYER_VIEWER'];

describe('access declarations', () => {
  it('covers every operation of the product schema', () => {
    const { schema, rules } = createApiSchema(service);
    const operations = [schema.getQueryType(), schema.getMutationType()].flatMap((type) =>
      Object.keys(type?.getFields() ?? {}).map((field) => `${type?.name ?? ''}.${field}`),
    );
    expect([...rules.keys()].sort()).toEqual(operations.sort());
    expect(schema.getSubscriptionType()).toBeUndefined();
    // Written out so that opening an operation is a visible change to this test.
    expect(Object.fromEntries(rules)).toEqual({
      'Query.serviceInfo': { allow: 'PUBLIC' },
      'Query.viewer': { allow: 'AUTHENTICATED' },
      'Query.employees': { allow: 'TENANT', roles: employers },
      'Query.employee': { allow: 'TENANT', roles: employers },
      'Query.me': { allow: 'SELF' },
      'Mutation.recordSignIn': { allow: 'AUTHENTICATED' },
      'Mutation.recordSignOut': { allow: 'AUTHENTICATED' },
    });
  });

  it.each([
    ['extend type Query { open: String }', 'Query.open does not declare @access'],
    ['extend type Mutation { open: String }', 'Mutation.open does not declare @access'],
    ['type Subscription { open: String }', 'Subscription.open does not declare @access'],
    ['extend type Query { open: String @access(allow: TENANT) }', 'must list roles'],
    ['extend type Query { open: String @access(allow: TENANT, roles: []) }', 'must list roles'],
    ['extend type Query { open: String @access(allow: PLATFORM) }', 'must list platformRoles'],
    [
      'extend type Query { open: String @access(allow: PUBLIC, roles: [EMPLOYER_ADMIN]) }',
      'must list roles',
    ],
  ])('does not start with %s', (typeDefs, message) => {
    expect(() => createApiSchema(service, { typeDefs })).toThrow(message);
  });

  it('does not start without the directive', () => {
    const schema = createSchema<RequestContext>({ typeDefs: 'type Query { open: String }' });
    expect(() => enforceAccess(schema)).toThrow('does not define @access');
  });
});

describe('query limits', () => {
  const schema = createSchema({
    typeDefs:
      'type Query { node: Node nodes: [Node!]! } type Node { id: ID node: Node nodes: [Node!]! }',
  });
  const problems = (query: string) =>
    validate(schema, parse(query), [limitQueries({ depth: 4, cost: 50, listSize: 10 })]).map(
      ({ message }) => message,
    );

  it('allows a query at the limits', () => {
    expect(problems('{ node { node { node { id } } } }')).toEqual([]);
    expect(problems('{ nodes { a: id b: id c: id d: id } node { id } }')).toEqual([]);
  });

  it.each([
    ['nesting', '{ node { node { node { node { id } } } } }'],
    ['inline fragments', '{ node { ... on Node { node { node { ... { node { id } } } } } } }'],
    [
      'fragments',
      '{ node { ...A } } fragment A on Node { node { ...B } } fragment B on Node { node { node { id } } }',
    ],
  ])('refuses depth through %s', (_case, query) => {
    expect(problems(query)).toEqual(['The query is 5 levels deep. The limit is 4.']);
  });

  it('counts aliases, lists and every use of a fragment', () => {
    const aliases = Array.from({ length: 51 }, (_, index) => `a${String(index)}: __typename`);
    expect(problems(`{ ${aliases.join(' ')} }`)).toEqual(['The query costs 51. The limit is 50.']);
    expect(problems('{ nodes { nodes { id } } }')).toEqual([
      'The query costs 111. The limit is 50.',
    ]);
    expect(
      problems('{ a: nodes { ...F } b: nodes { ...F } } fragment F on Node { a: id b: id c: id }'),
    ).toEqual(['The query costs 62. The limit is 50.']);
  });

  it('measures doubling fragments quickly and survives cycles', () => {
    const count = 60;
    const fragments = Array.from({ length: count }, (_, index) =>
      index === count - 1
        ? `fragment F${String(index)} on Node { id }`
        : `fragment F${String(index)} on Node { ...F${String(index + 1)} ...F${String(index + 1)} }`,
    );
    expect(problems(`{ node { ...F0 } } ${fragments.join(' ')}`)).toHaveLength(1);
    expect(
      problems('{ node { ...A } } fragment A on Node { ...B } fragment B on Node { ...A }'),
    ).toEqual([]);
  });
});

describe('opaque ids', () => {
  const id = '0190f3a0-0000-7000-8000-000000000001';

  it('round-trips and rejects anything else', () => {
    const opaque = encodeId('employee', id);
    expect(decodeId('employee', opaque)).toBe(id);
    expect(decodeId('tenant', opaque)).toBeNull();
    for (const forged of ['', id, `${opaque}=`, `${opaque} `, encodeId('employee', "' OR 1=1 --")])
      expect(decodeId('employee', forged)).toBeNull();
  });
});
