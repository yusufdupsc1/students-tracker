/**
 * Security, Input Validation, and Output Encoding Utilities
 *
 * - Normalizes/validates imported or user-provided plain text without regex HTML mangling
 *   (so legitimate math comparisons like `a < b` or strings like `Bio-data: ...` stay intact;
 *   React JSX handles DOM text-node escaping, and `escapeHtml` encodes any raw HTML sinks).
 * - Enforces CSP-compatible `data:image/*;base64,...` caps for school logos.
 * - Detects and scrubs prototype pollution keys (`__proto__`, `constructor`, `prototype`).
 */

const POLLUTED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const MAX_TEXT_INPUT_LENGTH = 500;
export const MAX_LOGO_DATA_URL_LENGTH = 140_000; // ~100 KB binary image encoded as Base64 data URL

const SAFE_LOGO_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "/": "&#x2F;",
};

/**
 * Output-encodes arbitrary text for safe insertion into HTML markup.
 * Converts `&`, `<`, `>`, `"`, `'`, and `/` to HTML entities.
 */
export function escapeHtml(input: unknown): string {
  if (input == null) return "";
  return String(input).replace(/[&<>"'/]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Normalizes and validates plain-text fields (student names, guardian, village, remarks,
 * school fields) without destructive regex tag/protocol stripping.
 * - Rejects non-primitive objects/symbols
 * - Strips non-printable ASCII control chars except `\n`
 * - Applies Unicode NFC normalization, trims whitespace, and caps length
 */
export function normalizeAndValidateText(
  input: unknown,
  maxLength = MAX_TEXT_INPUT_LENGTH,
): string {
  if (input == null) return "";
  if (
    typeof input !== "string" &&
    typeof input !== "number" &&
    typeof input !== "boolean"
  ) {
    return "";
  }
  let noCtrl = "";
  const rawStr = String(input);
  for (let i = 0; i < rawStr.length; i++) {
    const code = rawStr.charCodeAt(i);
    if (
      (code >= 0x20 && code !== 0x7f) ||
      code === 0x0a // preserve newline
    ) {
      noCtrl += rawStr[i];
    }
  }
  const cleaned = noCtrl.normalize("NFC").trim();
  if (!cleaned) return "";
  return cleaned.length > maxLength
    ? cleaned.slice(0, maxLength).trim()
    : cleaned;
}

/**
 * Validates that a school logo URL is a CSP-compatible, raster-only `data:image/*;base64,...`
 * payload within `MAX_LOGO_DATA_URL_LENGTH`. Rejects `https:`, `http:`, `javascript:`, and `image/svg+xml`.
 */
export function validateLogoDataUrl(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_LOGO_DATA_URL_LENGTH) return undefined;
  if (!SAFE_LOGO_DATA_URL_RE.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Recursively scans any object or array for prototype pollution keys.
 * Returns true if dangerous keys (__proto__, constructor, prototype) are present.
 */
export function containsPrototypePollution(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsPrototypePollution);
  const obj = value as Record<string, unknown>;
  const keys = Object.getOwnPropertyNames(obj);
  for (const key of keys) {
    if (POLLUTED_KEYS.has(key.toLowerCase())) return true;
    if (containsPrototypePollution(obj[key])) return true;
  }
  return false;
}

/**
 * Creates a prototype-clean copy of a plain record by dropping forbidden keys.
 */
export function cleanObject<T extends Record<string, unknown>>(obj: T): T {
  const clean = Object.create(null) as T;
  for (const [k, v] of Object.entries(obj)) {
    if (!POLLUTED_KEYS.has(k.toLowerCase())) {
      clean[k as keyof T] = v as T[keyof T];
    }
  }
  return clean;
}
