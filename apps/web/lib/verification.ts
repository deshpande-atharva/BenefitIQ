import type { ComparisonQuery } from '../graphql/generated/graphql';

/** The comparison as the server gives it. */
export type ServedComparison = ComparisonQuery['myComparison'];

/** What the server says about a result that the browser calculated. */
export type Verification =
  | { readonly match: true }
  /** The server's own result, which replaces the one from the browser. */
  | { readonly match: false; readonly comparison: ServedComparison };
