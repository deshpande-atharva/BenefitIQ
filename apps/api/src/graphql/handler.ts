import { readFileSync } from 'node:fs';
import { NoSchemaIntrospectionCustomRule } from 'graphql';
import { createSchema, createYoga, type Plugin } from 'graphql-yoga';
import type { RuntimeConfig } from '../config.ts';
import { enforceAccess } from './access.ts';
import type { RequestContext } from './context.ts';
import { limitQueries, queryLimits } from './limits.ts';
import { createResolvers, type ServiceInfo } from './resolvers.ts';

const typeDefs = readFileSync(new URL('../../schema/schema.graphql', import.meta.url), 'utf8');

type SchemaPart = Pick<
  Parameters<typeof createSchema<RequestContext>>[0],
  'typeDefs' | 'resolvers'
>;

/** `extra` is for tests that need an operation the product does not have. */
export function createApiSchema(service: ServiceInfo, extra?: SchemaPart) {
  const schema = createSchema<RequestContext>({
    typeDefs: [typeDefs, extra?.typeDefs ?? []].flat(),
    resolvers: [createResolvers(service), extra?.resolvers ?? []].flat(),
  });
  return { schema, rules: enforceAccess(schema) };
}

export function createGraphqlHandler(
  nodeEnv: RuntimeConfig['NODE_ENV'],
  { schema }: ReturnType<typeof createApiSchema>,
) {
  const isDevelopment = nodeEnv === 'development';
  const validation: Plugin = {
    onValidate({ addValidationRule }) {
      addValidationRule(limitQueries(queryLimits, !isDevelopment));
      if (!isDevelopment) addValidationRule(NoSchemaIntrospectionCustomRule);
    },
  };
  return createYoga<RequestContext>({
    schema,
    graphqlEndpoint: '/graphql',
    graphiql: isDevelopment,
    landingPage: false,
    batching: false,
    cors: false,
    logging: false,
    // Yoga would answer with the id that the client sent instead of the one in the log and audit trail.
    requestId: false,
    plugins: [validation],
  });
}
