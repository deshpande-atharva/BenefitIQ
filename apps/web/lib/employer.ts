import type { IncomeProxy, LocationBasis } from '../graphql/generated/graphql';

export const proxies: readonly (readonly [IncomeProxy, string])[] = [
  ['FORM_W2_WAGES', 'Form W-2 wages'],
  ['RATE_OF_PAY', 'Rate of pay'],
  ['FEDERAL_POVERTY_LINE', 'Federal poverty line'],
];

export const locations: readonly (readonly [LocationBasis, string])[] = [
  ['RESIDENCE', 'By home'],
  ['PRIMARY_WORKSITE', 'By worksite'],
];

/** Every combination, in the order of the table's columns. */
export const harbors = proxies.flatMap(([proxy, proxyName]) =>
  locations.map(([location, locationName]) => ({ proxy, proxyName, location, locationName })),
);
