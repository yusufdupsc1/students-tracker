import { reportError } from "./errorReporter";

/**
 * Navigation Security & Route Context Helpers
 * Ensures safe internal redirection, open-redirect prevention, and route metadata.
 */

/**
 * Sanitizes and validates a redirect/return target to ensure it is strictly
 * an internal same-origin relative path starting with `/app` or `/`.
 * Rejects external protocols (https:, http:, javascript:, data:), protocol-relative
 * URLs (//evil.com), backslash tricks (/\evil.com), control characters, and malformed inputs.
 */
export function sanitizeReturnUrl(
  target: string | null | undefined,
  fallback = "/app",
): string {
  if (!target || typeof target !== "string") return fallback;
  const trimmed = target.trim();
  if (!trimmed) return fallback;

  // Disallow control characters, whitespace (\r, \n, \t), raw backslashes, and encoded backslashes (%5c)
  const hasControl =
    /[\r\n\t\x7f]/.test(trimmed) ||
    [...trimmed].some((ch) => ch.charCodeAt(0) < 0x20);
  if (hasControl || trimmed.includes("\\") || /%5c/i.test(trimmed)) {
    return fallback;
  }

  // Must strictly start with a single forward slash and reject protocol-relative or authority prefixes
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /^\/%2f/i.test(trimmed) ||
    trimmed.startsWith("/@")
  ) {
    return fallback;
  }

  // Disallow URL scheme delimiters anywhere before query/hash
  const pathPart = (trimmed.split("?")[0] ?? "").split("#")[0] ?? "";
  if (pathPart.includes(":")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.protocol !== "http:" || parsed.host !== "localhost") {
      return fallback;
    }

    const pathname = parsed.pathname;
    if (pathname.startsWith("//") || pathname.includes("\\")) {
      return fallback;
    }
    try {
      const decodedPath = decodeURIComponent(pathname);
      if (decodedPath.startsWith("//") || decodedPath.includes("\\")) {
        return fallback;
      }
    } catch (err) {
      reportError(err, "navigation.decodePath", { target: trimmed });
      return fallback;
    }

    // Strict route boundary: exact `/app` or `/app/*`, plus exact `/`, `/login`, `/signup`
    const isAllowed =
      pathname === "/app" ||
      pathname.startsWith("/app/") ||
      pathname === "/" ||
      pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/reset-password" ||
      pathname === "/verify" ||
      pathname.startsWith("/verify/");
    if (!isAllowed) {
      return fallback;
    }

    return parsed.pathname + parsed.search + parsed.hash;
  } catch (err) {
    reportError(err, "navigation.sanitizeReturnUrl", { target: trimmed });
    return fallback;
  }
}

/**
 * Maps known application paths to Bengali UI titles for breadcrumbs and document title.
 */
export function getAppRouteTitle(pathname: string): string {
  // Strip trailing slashes
  const clean = pathname.replace(/\/+$/, "") || "/";

  if (clean === "/app" || clean === "/app/dashboard") return "ড্যাশবোর্ড";
  if (clean === "/app/fln") return "FLN ককপিট";
  if (clean === "/app/roster") return "শ্রেণি তালিকা";
  if (clean === "/app/attendance") return "দৈনিক উপস্থিতি";
  if (clean === "/app/report-card") return "ফলাফল কার্ড";
  if (clean === "/app/mtr") return "FLN ও MTR ট্র্যাকিং";
  if (clean === "/app/data-entry") return "নম্বর এন্ট্রি";
  if (clean === "/app/fln-entry") return "FLN রুব্রিক এন্ট্রি";
  if (clean === "/app/skill-gap") return "স্কিল-গ্যাপ হিটম্যাপ";
  if (clean === "/app/search") return "শিক্ষার্থী অনুসন্ধান";
  if (clean === "/app/import") return "ইমপোর্ট ও ব্যাকআপ";
  if (clean === "/app/settings") return "সিস্টেম সেটিংস";
  if (clean === "/app/qr-ids") return "আইডি কার্ড ও সনদপত্র";
  if (clean === "/app/stipend-return") return "উপবৃত্তি ও মাসিক AUEO রিটার্ন";
  if (clean === "/verify" || clean.startsWith("/verify/"))
    return "সনদপত্র যাচাই";
  if (clean === "/app/admin") return "অ্যাডমিন ড্যাশবোর্ড";
  if (clean === "/login") return "লগইন";
  if (clean === "/signup") return "সাইন আপ";
  if (clean === "/") return "হোম";

  return "স্কুল ম্যানেজমেন্ট";
}

/**
 * Human-friendly labels for terms
 */
export const TERM_LABELS: Record<string, string> = {
  term1: "১ম প্রান্তিক",
  term2: "২য় প্রান্তিক",
  term3: "৩য় প্রান্তিক",
  annual: "বার্ষিক সারাংশ",
};
