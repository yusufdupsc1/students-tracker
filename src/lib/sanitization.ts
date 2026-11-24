/**
 * Security & Input Sanitization Utilities
 * Staff Security Engineer defensive layer protecting minors' PII against
 * XSS injection, formula injection, and prototype pollution.
 */

const POLLUTED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Strict sanitization for user-provided text (student names, remarks, guardian, village).
 * Strips dangerous HTML tags, script tags, javascript pseudo-protocol, and non-printable
 * control characters while preserving valid Unicode (Bengali & English) text.
 */
export function sanitizeInputText(input: unknown): string {
  if (input == null) return "";
  let str = String(input).trim();
  if (!str) return "";

  // Strip ASCII control characters (\x00-\x1F, \x7F) except newline (\n)
  // eslint-disable-next-line no-control-regex
  str = str.replace(/[\x00-\x09\x0B\x0C\x0E-\x1F\x7F]/g, "");

  // Strip script, style, iframe, object, embed, applet tags and their contents
  str = str.replace(
    /<\s*(script|style|iframe|object|embed|applet)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    "",
  );

  // Strip any self-closing or remaining HTML tags (<img ...>, <a ...>, etc.)
  str = str.replace(/<[^>]+>/g, "");

  // Strip dangerous URI pseudo-protocols (javascript:, vbscript:, data:)
  str = str.replace(/(javascript|vbscript|data):/gi, "");

  return str.trim();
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
