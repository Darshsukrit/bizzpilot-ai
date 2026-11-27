import { money, positiveMoney } from './contracts';

/**
 * Format a decimal-string money value for display only (INR).
 * Never use this output for calculation or round-trip to the API.
 */
export function formatInr(value: string): string {
  const parsed = money.safeParse(value);
  if (!parsed.success) return value;
  const num = Number(parsed.data);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Parse and validate a money input string. Returns the canonical decimal
 * string if valid, null otherwise. No JavaScript floating-point math is
 * used for authoritative money.
 */
export function parseMoney(input: unknown): string | null {
  const parsed = money.safeParse(input);
  if (!parsed.success) return null;
  return parsed.data;
}

/**
 * Validate a positive money value. Returns the canonical decimal string if
 * valid and > 0, null otherwise.
 */
export function parsePositiveMoney(input: unknown): string | null {
  const parsed = positiveMoney.safeParse(input);
  if (!parsed.success) return null;
  return parsed.data;
}

/**
 * Convert a validated decimal-string money value ("10", "10.5", "10.50")
 * into integer paise/cents using exact BigInt arithmetic.
 */
export function moneyToCents(value: string): bigint | null {
  const parsed = money.safeParse(value);
  if (!parsed.success) return null;
  const parts = parsed.data.split('.');
  const intPart = parts[0] ?? '0';
  const fracPart = parts[1] ?? '';
  return BigInt(intPart) * 100n + BigInt((fracPart + '00').slice(0, 2));
}

/**
 * Format a non-negative integer paise/cents BigInt into a canonical 2-decimal string.
 */
export function centsToMoney(cents: bigint): string {
  const safe = cents < 0n ? 0n : cents;
  const int = (safe / 100n).toString();
  const frac = (safe % 100n).toString().padStart(2, '0');
  return `${int}.${frac}`;
}

/**
 * Sum an array of decimal-string money values using BigInt arithmetic to
 * avoid floating-point error. Returns a canonical decimal string.
 * Intended for client-side display totals only; authoritative totals are
 * computed server-side.
 */
export function sumMoney(values: string[]): string {
  let total = 0n;
  for (const v of values) {
    const cents = moneyToCents(v);
    if (cents === null) continue;
    total += cents;
  }
  return centsToMoney(total);
}

/**
 * Subtract b from a (a - b) using BigInt arithmetic to avoid floating-point error.
 * Returns the decimal string and an isNegative boolean flag.
 */
export function subtractMoney(a: string, b: string): { result: string; isNegative: boolean } {
  const centsA = moneyToCents(a);
  const centsB = moneyToCents(b);
  if (centsA === null || centsB === null) {
    throw new Error('Invalid money input for subtractMoney');
  }
  const diff = centsA - centsB;
  const isNegative = diff < 0n;
  const absDiff = isNegative ? -diff : diff;
  return { result: centsToMoney(absDiff), isNegative };
}
