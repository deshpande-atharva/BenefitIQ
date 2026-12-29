import type { ComparisonChoices } from '@benefitiq/rules';
import { comparisonOptions } from '@benefitiq/rules/present';
import { oneOf, readMonth, type Params } from './months';

export const { scenarios, multipliers } = comparisonOptions();
const scenarioIds = scenarios.map(({ id }) => id);

export const variations = {
  SILVER_73: 'Silver plan with reduced cost sharing (73%)',
  SILVER_87: 'Silver plan with reduced cost sharing (87%)',
  SILVER_94: 'Silver plan with reduced cost sharing (94%)',
  ZERO_COST_SHARING: 'Zero cost sharing',
  LIMITED_COST_SHARING: 'Limited cost sharing',
} as const;
type Variation = keyof typeof variations;

export const decisions = {
  ACCEPTED: 'I accept the ICHRA',
  OPTED_OUT: 'I opt out of the ICHRA',
} as const;

export const multiplierNames: Readonly<Record<string, string>> = {
  '1/1': 'As assumed',
  '1/2': 'Half of the assumed prices',
  '3/2': 'One and a half times the assumed prices',
};

/** What the person looks at. It never holds a result, an allowance or household data. */
export interface Choices extends ComparisonChoices {
  readonly month: string;
}

const list = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** Reads choices from an address or a form. Anything unknown falls back to the default. */
export function readChoices(params: Params, today?: Date): Choices {
  const asked = list(params.scenario);
  const chosen = scenarioIds.filter((id) => asked.includes(id));
  const variation = oneOf(params.variation) ?? '';
  return {
    month: readMonth(params, today),
    scenarioIds: chosen.length > 0 ? chosen : scenarioIds,
    multiplier: multipliers.find((item) => item === oneOf(params.multiplier)) ?? '1/1',
    decision: oneOf(params.decision) === 'OPTED_OUT' ? 'OPTED_OUT' : 'ACCEPTED',
    variation: Object.hasOwn(variations, variation) ? (variation as Variation) : null,
  };
}

/** The part of an address that brings the same choices back. */
export function choicesQuery(
  { month, scenarioIds: chosen, multiplier, decision, variation }: Choices,
  extra: Readonly<Record<string, string>> = {},
): string {
  const query = new URLSearchParams({ month });
  if (chosen.length < scenarioIds.length) for (const id of chosen) query.append('scenario', id);
  if (multiplier !== '1/1') query.set('multiplier', multiplier);
  if (decision !== 'ACCEPTED') query.set('decision', decision);
  if (variation) query.set('variation', variation);
  for (const [name, value] of Object.entries(extra)) if (value) query.set(name, value);
  return query.toString();
}
