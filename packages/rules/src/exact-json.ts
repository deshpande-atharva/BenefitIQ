const tag = '$integer';

/** JSON that keeps bigints exact, so that a copy gives the same results as the original. */
export const toExactJson = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'bigint' ? { [tag]: item.toString() } : item,
  );

/** Reads what `toExactJson` wrote. The caller vouches for the type. */
export const fromExactJson = (text: string): unknown =>
  JSON.parse(text, (_key, item: unknown) =>
    typeof item === 'object' && item !== null && tag in item && typeof item[tag] === 'string'
      ? BigInt(item[tag])
      : item,
  );
