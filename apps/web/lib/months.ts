/** The plan year for which plan data and look-up tables are published. */
export const planYear = 2027;

export const months: readonly string[] = Array.from(
  { length: 12 },
  (_, index) => `${String(planYear)}-${String(index + 1).padStart(2, '0')}-01`,
);

export type Params = Readonly<Record<string, string | string[] | undefined>>;

export const oneOf = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The month asked for, or else the current one, moved into the plan year. */
export function readMonth(params: Params, today = new Date()): string {
  const asked = months.find((month) => month === oneOf(params.month));
  if (asked) return asked;
  const current = `${today.toISOString().slice(0, 7)}-01`;
  const first = months[0] ?? '';
  const last = months.at(-1) ?? '';
  return current < first ? first : current > last ? last : current;
}
