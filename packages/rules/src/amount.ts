import { add, type Cents } from './numeric.ts';
import type { Amount, Gap, ReasonCode } from './types.ts';

export const known = (amount: Cents): Amount => ({ state: 'KNOWN', cents: amount });

export const missing = (state: Gap['state'], component: string, reason: ReasonCode): Amount => ({
  state,
  gaps: [{ component, state, reason }],
});

/** Adds amounts without hiding gaps: the total is known only when every part is. */
export function total(parts: readonly Amount[]): Amount {
  const knownParts: Cents[] = [];
  const gaps: Gap[] = [];
  for (const part of parts) {
    if (part.state === 'KNOWN') knownParts.push(part.cents);
    else {
      gaps.push(...part.gaps);
      if (part.state === 'PARTIAL') knownParts.push(part.knownCents);
    }
  }
  if (gaps.length === 0) return known(add(...knownParts));
  const unique = [...new Map(gaps.map((gap) => [`${gap.component}\n${gap.reason}`, gap])).values()];
  if (knownParts.length > 0) {
    return { state: 'PARTIAL', knownCents: add(...knownParts), gaps: unique };
  }
  const state = unique.every((gap) => gap.state === 'UNSUPPORTED') ? 'UNSUPPORTED' : 'UNKNOWN';
  return { state, gaps: unique };
}
