// Bidirectional Bengali/English numeral conversion.
// Bengali digits: ০১২৩৪৫৬৭৮৯ (U+09E6–U+09EF)
// Also handles Arabic-Indic digits: ٠١٢٣٤٥٦٧٨٩ (U+0660–U+0669) and Extended Arabic-Indic: ۰۱۲۳۴۵۶۷۸۹ (U+06F0–U+06F9)

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const ARABIC_INDIC = "٠١٢٣৪٥٦٧٨٩";
const EXT_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

function buildDigitMap(digits: string): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < 10; i++) {
    map.set(digits[i], String(i));
  }
  return map;
}

const BN_TO_EN_MAP = buildDigitMap(BN_DIGITS);
const ARABIC_TO_EN_MAP = buildDigitMap(ARABIC_INDIC);
const EXT_ARABIC_TO_EN_MAP = buildDigitMap(EXT_ARABIC_INDIC);

const EN_TO_BN_MAP = new Map<string, string>();
for (let i = 0; i < 10; i++) {
  EN_TO_BN_MAP.set(String(i), BN_DIGITS[i]);
}

/**
 * Parse a string that may contain Bengali (or Arabic-Indic) digits into a number.
 * Whitespace and decimal points are preserved. Returns NaN if no digits found.
 *
 * Examples:
 *   parseLocalizedNumber("৪৫") === 45
 *   parseLocalizedNumber("৪৫.৫") === 45.5
 *   parseLocalizedNumber(" roll ১২ ") === 12
 *   parseLocalizedNumber("abc") === NaN
 */
export function parseLocalizedNumber(input: string): number {
  const normalized = String(input)
    .replace(/[০-৯]/g, (d) => BN_TO_EN_MAP.get(d)!)
    .replace(/[٠-٩]/g, (d) => ARABIC_TO_EN_MAP.get(d)!)
    .replace(/[۰-۹]/g, (d) => EXT_ARABIC_TO_EN_MAP.get(d)!);
  const trimmed = normalized.trim();
  if (trimmed === "") return NaN;
  // Extract the first numeric token from the string (handles mixed text like " roll ১২ ")
  const match = trimmed.match(/-?\d+\.?\d*/);
  if (!match) return NaN;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Format a number (or numeric string) using Bengali digits.
 * Non-digit characters (e.g. ".", "-") are left untouched.
 *
 * Examples:
 *   toBn(45) === "৪৫"
 *   toBn("45.5") === "৪৫.৫"
 */
export function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}

/**
 * Convert Bengali digits in a string to English (Arabic) digits.
 * Non-digit characters are left untouched.
 */
export function bnToEn(input: string): string {
  return String(input).replace(/[০-৯]/g, (d) => BN_TO_EN_MAP.get(d)!);
}

/**
 * Convert English (Arabic) digits in a string to Bengali digits.
 * Non-digit characters are left untouched.
 */
export function enToBn(input: string): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}
