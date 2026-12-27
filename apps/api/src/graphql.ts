import { readFileSync } from 'node:fs';
import { NoSchemaIntrospectionCustomRule } from 'graphql';
import { createSchema, createYoga, type Plugin } from 'graphql-yoga';
import type { RuntimeConfig } from './config.ts';

const typeDefs = readFileSync(new URL('../schema/schema.graphql', import.meta.url), 'utf8');

export interface ServiceInfo {
  name: string;
  version: string;
}

const disableIntrospection: Plugin = {
  onValidate({ addValidationRule }) {
    addValidationRule(NoSchemaIntrospectionCustomRule);
  },
};

export function createGraphqlHandler(nodeEnv: RuntimeConfig['NODE_ENV'], service: ServiceInfo) {
  const isDevelopment = nodeEnv === 'development';
  return createYoga({
    schema: createSchema({ typeDefs, resolvers: { Query: { serviceInfo: () => service } } }),
    graphqlEndpoint: '/graphql',
    graphiql: isDevelopment,
    landingPage: false,
    cors: false,
    logging: false,
    plugins: isDevelopment ? [] : [disableIntrospection],
  });
}
