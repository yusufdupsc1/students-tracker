// Bidirectional Bengali/English numeral conversion.
// Bengali digits: ০১২৩৪৫৬৭৮৯ (U+09E6–U+09EF)

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

const BN_TO_EN: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (let i = 0; i < 10; i += 1) {
    map[BN_DIGITS[i]] = String(i);
  }
  return map;
})();

/**
 * Converts ASCII digits `0-9` to Bengali digits `০-৯`.
 * Returns `""` for `null`/`undefined`.
 */
export function toBnDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) {
    return "";
  }
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * Converts Bengali digits `০-৯` to ASCII digits `0-9` and trims whitespace.
 */
export function toEnDigits(input: string): string {
  return input.replace(/[০-৯]/g, (bn) => BN_TO_EN[bn]).trim();
}

/**
 * String-only overload used by existing callers: returns a plain number
 * (NaN when no valid number can be parsed).
 */
export function parseLocalizedNumber(input: string): number;
/**
 * Parses a localized number string (English or Bengali digits, optional
 * leading minus, optional decimal point) into a finite JS number.
 * Returns `null` for null/undefined/empty/whitespace/non-finite/garbage input.
 */
export function parseLocalizedNumber(
  raw: string | number | null | undefined,
): number | null;
export function parseLocalizedNumber(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const text = typeof raw === "number" ? String(raw) : String(raw).trim();
  if (text === "") {
    return null;
  }
  const normalized = text.replace(/[০-৯]/g, (bn) => BN_TO_EN[bn]);
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/**
 * Format a number (or numeric string) using Bengali digits.
 * Non-digit characters (e.g. ".", "-") are left untouched.
 */
export function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}

/**
 * Convert Bengali digits in a string to English (Arabic) digits.
 * Non-digit characters are left untouched.
 */
export function bnToEn(input: string): string {
  return String(input).replace(/[০-৯]/g, (bn) => BN_TO_EN[bn]);
}

/**
 * Convert English (Arabic) digits in a string to Bengali digits.
 * Non-digit characters are left untouched.
 */
export function enToBn(input: string): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}
