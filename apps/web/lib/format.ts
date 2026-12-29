/** Formats integer cents without passing through a floating-point number. */
export function dollars(cents: string): string {
  const digits = cents.padStart(3, '0');
  return `$${digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',')}.${digits.slice(-2)}`;
}

/** Reads dollars as a person types them. Null when the text is not an amount. */
export function centsFrom(text: string): string | null {
  const read = /^\$?(\d{1,3}(?:,\d{3})+|\d{1,10})(?:\.(\d{2}))?$/.exec(text.trim());
  if (!read) return null;
  return BigInt(`${(read[1] ?? '').replaceAll(',', '')}${read[2] ?? '00'}`).toString();
}

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const nameOf = (month: string | undefined) => monthNames[Number(month) - 1] ?? '';

/** 2027-03-01 becomes March 2027. */
export const monthName = (date: string): string => {
  const [year = '', month] = date.split('-');
  return `${nameOf(month)} ${year}`;
};

/** 2027-03-09 becomes March 9, 2027. */
export const dayName = (date: string): string => {
  const [year = '', month, day] = date.slice(0, 10).split('-');
  return `${nameOf(month)} ${String(Number(day))}, ${year}`;
};

/** The exact fraction 511/5000 becomes 10.22%. Null when it has no short decimal form. */
export function percent(fraction: string): string | null {
  const [numerator, denominator] = fraction.split('/').map((part) => BigInt(part));
  if (numerator === undefined || !denominator) return null;
  const scaled = numerator * 1_000_000n;
  if (scaled % denominator !== 0n) return null;
  const digits = String(scaled / denominator).padStart(5, '0');
  const decimals = digits.slice(-4).replace(/0+$/, '');
  return `${digits.slice(0, -4)}${decimals ? `.${decimals}` : ''}%`;
}

/** SOME_CODE becomes Some code. */
export const words = (code: string): string => {
  const text = code.toLowerCase().replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
