import { parseCents, parseHundredths, rational, renderHundredths, type Rational } from './exact.ts';

/** `exempt`: the deductible does not apply. `after`: applies once it is met. */
export type DeductibleRule = 'exempt' | 'after';
export type CopayUnit = 'service' | 'day' | 'stay';

/** `with`: the copay is paid first and the remaining allowed charge accrues to the deductible. */
export type CopayTerm =
  | { readonly kind: 'notApplicable' }
  | { readonly kind: 'noCharge'; readonly deductible: DeductibleRule }
  | {
      readonly kind: 'copay';
      readonly cents: bigint;
      readonly unit: CopayUnit;
      readonly deductible: DeductibleRule | 'with';
    };

export type CoinsuranceTerm =
  | { readonly kind: 'notApplicable' }
  | { readonly kind: 'noCharge'; readonly deductible: DeductibleRule }
  | { readonly kind: 'coinsurance'; readonly rate: Rational; readonly deductible: DeductibleRule };

export type CostSharing =
  | { readonly kind: 'noSeparateTier' }
  | { readonly kind: 'none'; readonly deductible: DeductibleRule }
  | Extract<CopayTerm, { kind: 'copay' }>
  | {
      readonly kind: 'copayUntilDeductibleMet';
      readonly cents: bigint;
      readonly unit: CopayUnit;
    }
  | Extract<CoinsuranceTerm, { kind: 'coinsurance' }>;

export type UnsupportedReason =
  | 'MISSING_VALUE'
  | 'UNRECOGNIZED_FORM'
  | 'MALFORMED_AMOUNT'
  | 'TOO_MANY_DECIMALS'
  | 'PERCENT_OUT_OF_RANGE'
  | 'NO_CHARGE_CONFLICT'
  | 'DEDUCTIBLE_CONFLICT'
  | 'COPAY_DURATION_AMBIGUOUS'
  | 'COMBINATION_UNDEFINED';

export type ParseResult<T> =
  | { readonly status: 'supported'; readonly value: T }
  | { readonly status: 'unsupported'; readonly reason: UnsupportedReason };

const supported = <T>(value: T): ParseResult<T> => ({ status: 'supported', value });
const unsupported = (reason: UnsupportedReason): ParseResult<never> => ({
  status: 'unsupported',
  reason,
});

const sharedTerms = new Map([
  ['Not Applicable', { kind: 'notApplicable' }],
  ['No Charge', { kind: 'noCharge', deductible: 'exempt' }],
  ['No Charge after deductible', { kind: 'noCharge', deductible: 'after' }],
] as const);

const copayForm =
  /^\$([^\s%$]+)(?: Copay( per Day| per Stay)?( after deductible| with deductible)?)?$/;
const coinsuranceForm = /^([^\s%$]+)%( Coinsurance after deductible)?$/;

export function parseCopay(text: string): ParseResult<CopayTerm> {
  if (text === '') return unsupported('MISSING_VALUE');
  const shared = sharedTerms.get(text as never);
  if (shared) return supported(shared);
  const match = copayForm.exec(text);
  // "$X Copay" without a qualifier is not a value CMS defines.
  if (!match || text.endsWith(' Copay')) return unsupported('UNRECOGNIZED_FORM');
  const amount = parseCents(match[1] ?? '');
  if (!amount.ok) return unsupported(amount.error);
  return supported({
    kind: 'copay',
    cents: amount.value,
    unit: match[2] === ' per Day' ? 'day' : match[2] === ' per Stay' ? 'stay' : 'service',
    deductible:
      match[3] === ' after deductible'
        ? 'after'
        : match[3] === ' with deductible'
          ? 'with'
          : 'exempt',
  });
}

export function parseCoinsurance(text: string): ParseResult<CoinsuranceTerm> {
  if (text === '') return unsupported('MISSING_VALUE');
  const shared = sharedTerms.get(text as never);
  if (shared) return supported(shared);
  const match = coinsuranceForm.exec(text);
  if (!match) return unsupported('UNRECOGNIZED_FORM');
  const percent = parseHundredths(match[1] ?? '');
  if (!percent.ok) return unsupported(percent.error);
  if (percent.value > 10_000n) return unsupported('PERCENT_OUT_OF_RANGE');
  return supported({
    kind: 'coinsurance',
    rate: rational(percent.value, 10_000n),
    deductible: match[2] ? 'after' : 'exempt',
  });
}

/**
 * Interprets a copay and coinsurance pair using the definitions in CMS's Plans & Benefits template
 * instructions. A pair those definitions contradict or leave open is unsupported.
 */
export function parseCostSharing(
  copayText: string,
  coinsuranceText: string,
  network: 'inNetworkTier1' | 'inNetworkTier2' | 'outOfNetwork',
): ParseResult<CostSharing> {
  const copayResult = parseCopay(copayText);
  if (copayResult.status === 'unsupported') return copayResult;
  const coinsuranceResult = parseCoinsurance(coinsuranceText);
  if (coinsuranceResult.status === 'unsupported') return coinsuranceResult;
  const copay = copayResult.value;
  const coinsurance = coinsuranceResult.value;

  if (copay.kind === 'notApplicable') {
    if (coinsurance.kind === 'notApplicable') {
      return supported(
        network === 'inNetworkTier2'
          ? { kind: 'noSeparateTier' }
          : { kind: 'none', deductible: 'exempt' },
      );
    }
    if (coinsurance.kind === 'noCharge') {
      return supported({ kind: 'none', deductible: coinsurance.deductible });
    }
    return supported(
      coinsurance.rate.numerator === 0n
        ? { kind: 'none', deductible: coinsurance.deductible }
        : coinsurance,
    );
  }

  if (coinsurance.kind === 'notApplicable') {
    if (copay.kind === 'noCharge') return supported({ kind: 'none', deductible: copay.deductible });
    return supported(
      copay.cents === 0n && copay.deductible !== 'with'
        ? { kind: 'none', deductible: copay.deductible }
        : copay,
    );
  }

  const coinsuranceIsZero = coinsurance.kind === 'noCharge' || coinsurance.rate.numerator === 0n;

  if (copay.kind === 'noCharge') {
    if (copay.deductible === 'exempt' && !coinsuranceIsZero)
      return unsupported('NO_CHARGE_CONFLICT');
    if (copay.deductible !== coinsurance.deductible) return unsupported('DEDUCTIBLE_CONFLICT');
    return supported(
      coinsuranceIsZero ? { kind: 'none', deductible: copay.deductible } : coinsurance,
    );
  }

  if (copay.cents === 0n && coinsuranceIsZero && copay.deductible === coinsurance.deductible) {
    return supported({ kind: 'none', deductible: coinsurance.deductible });
  }
  if (coinsurance.kind === 'noCharge') {
    if (coinsurance.deductible === 'exempt') return unsupported('NO_CHARGE_CONFLICT');
    return copay.deductible === 'exempt' ? unsupported('DEDUCTIBLE_CONFLICT') : supported(copay);
  }
  if (!coinsuranceIsZero) {
    return unsupported(
      copay.deductible === 'exempt' && coinsurance.deductible === 'after'
        ? 'DEDUCTIBLE_CONFLICT'
        : 'COMBINATION_UNDEFINED',
    );
  }
  if (coinsurance.deductible === 'after') {
    return copay.deductible === 'after'
      ? supported(copay)
      : unsupported(
          copay.deductible === 'exempt' ? 'DEDUCTIBLE_CONFLICT' : 'COPAY_DURATION_AMBIGUOUS',
        );
  }
  // The instructions reserve a plain 0% for a copay charged only until the deductible is met.
  if (copay.deductible === 'with') {
    return supported({ kind: 'copayUntilDeductibleMet', cents: copay.cents, unit: copay.unit });
  }
  return unsupported(
    copay.deductible === 'after' ? 'DEDUCTIBLE_CONFLICT' : 'COPAY_DURATION_AMBIGUOUS',
  );
}

const renderShared = (
  term: { kind: 'notApplicable' } | { kind: 'noCharge'; deductible: string },
) =>
  term.kind === 'notApplicable'
    ? 'Not Applicable'
    : term.deductible === 'after'
      ? 'No Charge after deductible'
      : 'No Charge';

export function renderCopay(term: CopayTerm): string {
  if (term.kind !== 'copay') return renderShared(term);
  const amount = `$${renderHundredths(term.cents)}`;
  const unit = { service: '', day: ' per Day', stay: ' per Stay' }[term.unit];
  const deductible = {
    exempt: '',
    after: ' after deductible',
    with: ' with deductible',
  }[term.deductible];
  return unit || deductible ? `${amount} Copay${unit}${deductible}` : amount;
}

export function renderCoinsurance(term: CoinsuranceTerm): string {
  if (term.kind !== 'coinsurance') return renderShared(term);
  const percent = renderHundredths((term.rate.numerator * 10_000n) / term.rate.denominator);
  return `${percent}%${term.deductible === 'after' ? ' Coinsurance after deductible' : ''}`;
}

export type JsonValue = string | { readonly [key: string]: JsonValue };

/** Converts parsed values for storage: bigints become decimal strings. */
export function toJson(value: CostSharing | CopayTerm | CoinsuranceTerm): JsonValue {
  const convert = (item: unknown): JsonValue =>
    typeof item === 'object' && item !== null
      ? Object.fromEntries(Object.entries(item).map(([key, child]) => [key, convert(child)]))
      : String(item);
  return convert(value);
}

/** Reads what `toJson` wrote. Throws on anything else, because stored terms were already parsed. */
export function costSharingFromJson(json: unknown): CostSharing {
  const invalid = () => new TypeError(`Not a stored cost-sharing term: ${JSON.stringify(json)}`);
  const field = (from: unknown, name: string): unknown =>
    typeof from === 'object' && from !== null && Object.hasOwn(from, name)
      ? (from as Record<string, unknown>)[name]
      : undefined;
  const integer = (value: unknown): bigint => {
    if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) throw invalid();
    return BigInt(value);
  };
  const oneOf = <const T extends string>(value: unknown, options: readonly T[]): T => {
    const found = options.find((option) => option === value);
    if (found === undefined) throw invalid();
    return found;
  };
  const deductible = field(json, 'deductible');
  const copay = () => ({
    cents: integer(field(json, 'cents')),
    unit: oneOf(field(json, 'unit'), ['service', 'day', 'stay']),
  });
  const kind = oneOf(field(json, 'kind'), [
    'noSeparateTier',
    'none',
    'copay',
    'copayUntilDeductibleMet',
    'coinsurance',
  ]);
  switch (kind) {
    case 'noSeparateTier':
      return { kind };
    case 'none':
      return { kind, deductible: oneOf(deductible, ['exempt', 'after']) };
    case 'copay':
      return { kind, ...copay(), deductible: oneOf(deductible, ['exempt', 'after', 'with']) };
    case 'copayUntilDeductibleMet':
      return { kind, ...copay() };
    case 'coinsurance': {
      const rate = field(json, 'rate');
      const denominator = integer(field(rate, 'denominator'));
      if (denominator === 0n) throw invalid();
      return {
        kind,
        rate: rational(integer(field(rate, 'numerator')), denominator),
        deductible: oneOf(deductible, ['exempt', 'after']),
      };
    }
  }
}
