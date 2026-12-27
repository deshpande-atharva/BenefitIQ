import type { CostSharing } from '@benefitiq/domain';
import { coinsuranceRounding } from './assumptions.ts';
import { add, least, share, subtract, zero, type Cents } from './numeric.ts';

export interface Charge {
  readonly deductible: Cents;
  readonly copay: Cents;
  readonly coinsurance: Cents;
}

export interface ChargeInput {
  readonly allowed: Cents;
  readonly deductibleLeft: Cents;
  /** Null when the out-of-pocket maximum does not apply to this cost sharing. */
  readonly moopLeft: Cents | null;
  /** The copay still due, already multiplied by days and reduced within an encounter. */
  readonly copayDue: Cents;
}

type Component = keyof Charge;

/**
 * What the member pays for one covered service. Amounts are listed in the order they are charged,
 * and stop when the out-of-pocket maximum is met. `uncappedCopay` is the copay before that stop.
 */
export function charge(
  terms: CostSharing,
  { allowed, deductibleLeft, moopLeft, copayDue }: ChargeInput,
): Charge & { readonly uncappedCopay: Cents } {
  const sequence: [Component, Cents][] = [];
  let remaining = allowed;
  const take = (component: Component, amount: Cents) => {
    const paid = least(amount, remaining);
    sequence.push([component, paid]);
    remaining = subtract(remaining, paid);
  };

  switch (terms.kind) {
    case 'none':
      if (terms.deductible === 'after') take('deductible', deductibleLeft);
      break;
    case 'copay':
      if (terms.deductible === 'after') take('deductible', deductibleLeft);
      take('copay', copayDue);
      if (terms.deductible === 'with') take('deductible', deductibleLeft);
      break;
    case 'copayUntilDeductibleMet':
      if (deductibleLeft > 0n) {
        take('copay', copayDue);
        take('deductible', deductibleLeft);
      }
      break;
    case 'coinsurance':
      if (terms.deductible === 'after') take('deductible', deductibleLeft);
      take('coinsurance', share(remaining, terms.rate, coinsuranceRounding));
      break;
    case 'noSeparateTier':
      throw new RangeError('Tier 2 terms cannot price a tier 1 service');
  }

  const paid = { deductible: zero, copay: zero, coinsurance: zero };
  const uncappedCopay = sequence.find(([component]) => component === 'copay')?.[1] ?? zero;
  let left = moopLeft;
  for (const [component, amount] of sequence) {
    const due = left === null ? amount : least(amount, left);
    paid[component] = add(paid[component], due);
    if (left !== null) left = subtract(left, due);
  }
  return { ...paid, uncappedCopay };
}
