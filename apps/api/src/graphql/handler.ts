import { readdirSync, readFileSync } from 'node:fs';
import { usePersistedOperations } from '@graphql-yoga/plugin-persisted-operations';
import { NoSchemaIntrospectionCustomRule, type DocumentNode } from 'graphql';
import { createSchema, createYoga, type Plugin } from 'graphql-yoga';
import type { RuntimeConfig } from '../config.ts';
import { enforceAccess } from './access.ts';
import type { RequestContext } from './context.ts';
import { limitQueries, queryLimits, trustedQueryLimits } from './limits.ts';
import { createResolvers, type ServiceInfo } from './resolvers.ts';
import type { TrustedOperations } from './trusted-operations.ts';

const schemaFolder = new URL('../../schema/', import.meta.url);
const typeDefs = readdirSync(schemaFolder)
  .filter((file) => file.endsWith('.graphql'))
  .map((file) => readFileSync(new URL(file, schemaFolder), 'utf8'));

type SchemaPart = Pick<
  Parameters<typeof createSchema<RequestContext>>[0],
  'typeDefs' | 'resolvers'
>;

/** `extra` is for tests that need an operation the product does not have. */
export function createApiSchema(service: ServiceInfo, extra?: SchemaPart) {
  const schema = createSchema<RequestContext>({
    typeDefs: [...typeDefs, extra?.typeDefs ?? []].flat(),
    resolvers: [createResolvers(service), extra?.resolvers ?? []].flat(),
  });
  return { schema, rules: enforceAccess(schema) };
}

export interface OperationPolicy {
  readonly trusted: TrustedOperations;
  /** Whether a caller may send the text of any other operation. */
  readonly allowOthers: boolean;
}

export function createGraphqlHandler(
  nodeEnv: RuntimeConfig['NODE_ENV'],
  { schema }: ReturnType<typeof createApiSchema>,
  { trusted, allowOthers }: OperationPolicy,
) {
  const isDevelopment = nodeEnv === 'development';
  const trustedTexts = new Set(trusted.values());
  const validation: Plugin = {
    onValidate({ params, addValidationRule }) {
      const document = params.documentAST as DocumentNode;
      const limits = trustedTexts.has(document.loc?.source.body ?? '')
        ? trustedQueryLimits
        : queryLimits;
      addValidationRule(limitQueries(limits, !isDevelopment));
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
    plugins: [
      usePersistedOperations({
        getPersistedOperation: (hash) => trusted.get(hash) ?? null,
        allowArbitraryOperations: allowOthers,
      }),
      validation,
    ],
  });
}
