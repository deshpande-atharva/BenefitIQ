import {
  GraphQLError,
  isListType,
  getNamedType,
  getNullableType,
  isObjectType,
  isInterfaceType,
  Kind,
  type FragmentDefinitionNode,
  type GraphQLNamedType,
  type SelectionSetNode,
  type ValidationRule,
} from 'graphql';

export interface QueryLimits {
  readonly depth: number;
  /** Every selected field costs one, multiplied by `listSize` for each list above it. */
  readonly cost: number;
  readonly listSize: number;
}

export const queryLimits: QueryLimits = { depth: 6, cost: 1_500, listSize: 10 };
/** For the listed operations of the web app, whose text a caller cannot change. */
export const trustedQueryLimits: QueryLimits = { depth: 8, cost: 12_000, listSize: 10 };

interface Measure {
  readonly depth: number;
  readonly cost: number;
}

/**
 * Refuses operations that are too deep or select too much. Aliases count each time. A fragment is
 * measured once, so nested spreads cannot make the check itself expensive.
 */
export const limitQueries =
  ({ depth, cost, listSize }: QueryLimits, countIntrospection = true): ValidationRule =>
  (context) => {
    const schema = context.getSchema();
    const fragments = new Map<string, Measure>();
    const open = new Set<string>();

    const measureFragment = (fragment: FragmentDefinitionNode | null | undefined): Measure => {
      const name = fragment?.name.value ?? '';
      const done = fragments.get(name);
      if (done) return done;
      // Another rule reports unknown fragments and cycles.
      if (!fragment || open.has(name)) return { depth: 0, cost: 0 };
      open.add(name);
      const type = schema.getType(fragment.typeCondition.name.value);
      const measured = measure(fragment.selectionSet, type);
      open.delete(name);
      fragments.set(name, measured);
      return measured;
    };

    const measure = (set: SelectionSetNode, parent: GraphQLNamedType | undefined): Measure => {
      let deepest = 0;
      let total = 0;
      const include = (part: Measure) => {
        deepest = Math.max(deepest, part.depth);
        total += part.cost;
      };
      for (const selection of set.selections) {
        if (selection.kind === Kind.FRAGMENT_SPREAD) {
          include(measureFragment(context.getFragment(selection.name.value)));
        } else if (selection.kind === Kind.INLINE_FRAGMENT) {
          const on = selection.typeCondition;
          include(measure(selection.selectionSet, on ? schema.getType(on.name.value) : parent));
        } else {
          const name = selection.name.value;
          if (!countIntrospection && name.startsWith('__')) continue;
          const field =
            isObjectType(parent) || isInterfaceType(parent) ? parent.getFields()[name] : undefined;
          const inner = selection.selectionSet
            ? measure(selection.selectionSet, field ? getNamedType(field.type) : undefined)
            : { depth: 0, cost: 0 };
          const times = field && isListType(getNullableType(field.type)) ? listSize : 1;
          include({ depth: inner.depth + 1, cost: 1 + times * inner.cost });
        }
      }
      return { depth: deepest, cost: total };
    };

    return {
      OperationDefinition(node) {
        const root = schema.getRootType(node.operation) ?? undefined;
        const measured = measure(node.selectionSet, root);
        if (measured.depth > depth)
          context.reportError(
            new GraphQLError(
              `The query is ${String(measured.depth)} levels deep. The limit is ${String(depth)}.`,
              {
                nodes: node,
                extensions: { code: 'QUERY_TOO_DEEP' },
              },
            ),
          );
        if (measured.cost > cost)
          context.reportError(
            new GraphQLError(
              `The query costs ${String(measured.cost)}. The limit is ${String(cost)}.`,
              {
                nodes: node,
                extensions: { code: 'QUERY_TOO_COSTLY' },
              },
            ),
          );
      },
    };
  };
