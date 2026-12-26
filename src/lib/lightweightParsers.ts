import { reportError } from "./errorReporter";
import { ValidationError } from "./errors";

/**
 * Zero-dependency boundary parsers for hot startup & UI paths so heavy Zod
 * schemas stay 100% lazy-loaded in backup, preflight, and sync chunks.
 */

export interface ValidatedEnvConfig {
  readonly supabase: {
    readonly baseUrl: string;
    readonly anonKey: string;
  } | null;
}

export function validateEnvVars(
  rawEnv: Record<string, unknown>,
): ValidatedEnvConfig {
  const rawUrl =
    typeof rawEnv.VITE_SUPABASE_URL === "string"
      ? rawEnv.VITE_SUPABASE_URL.trim()
      : "";
  const rawKey =
    typeof rawEnv.VITE_SUPABASE_ANON_KEY === "string"
      ? rawEnv.VITE_SUPABASE_ANON_KEY.trim()
      : "";

  if (rawUrl && !rawKey) {
    throw new ValidationError({
      code: "ENV_VALIDATION_ERROR",
      userMessage: {
        bn: "পরিবেশ ভেরিয়েবল (Env Vars) সঠিক নয়",
        en: "VITE_SUPABASE_ANON_KEY must be set when VITE_SUPABASE_URL is configured",
      },
    });
  }
  if (!rawUrl && rawKey) {
    throw new ValidationError({
      code: "ENV_VALIDATION_ERROR",
      userMessage: {
        bn: "পরিবেশ ভেরিয়েবল (Env Vars) সঠিক নয়",
        en: "VITE_SUPABASE_URL must be set when VITE_SUPABASE_ANON_KEY is configured",
      },
    });
  }
  if (!rawUrl || !rawKey) {
    return { supabase: null };
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Invalid protocol");
    }
  } catch (err) {
    throw new ValidationError({
      code: "ENV_VALIDATION_ERROR",
      userMessage: {
        bn: "পরিবেশ ভেরিয়েবল (Env Vars) সঠিক নয়",
        en: "VITE_SUPABASE_URL must be a valid http:// or https:// URL",
      },
      cause: err,
    });
  }

  return {
    supabase: { baseUrl: rawUrl.replace(/\/+$/, ""), anonKey: rawKey },
  };
}

export interface ValidatedAppSearchParams {
  readonly classId?: number | undefined;
  readonly term?: "term1" | "term2" | "term3" | "annual" | undefined;
  readonly roll?: number | undefined;
  readonly studentId?: string | undefined;
  readonly phase?: "baseline" | "midline" | "endline" | undefined;
  readonly subject?: "bangla" | "math" | "english" | undefined;
  readonly q?: string | undefined;
}

const VALID_TERMS = new Set(["term1", "term2", "term3", "annual"]);
const VALID_PHASES = new Set(["baseline", "midline", "endline"]);
const VALID_SUBJECTS = new Set(["bangla", "math", "english"]);

export function parseAppSearchParams(
  params: URLSearchParams,
): ValidatedAppSearchParams {
  const out: {
    classId?: number;
    term?: "term1" | "term2" | "term3" | "annual";
    roll?: number;
    studentId?: string;
    phase?: "baseline" | "midline" | "endline";
    subject?: "bangla" | "math" | "english";
    q?: string;
  } = {};

  const rawClass = params.get("classId") ?? params.get("class");
  if (rawClass) {
    const num = Number(rawClass);
    if (Number.isInteger(num) && num >= 1 && num <= 5) {
      out.classId = num;
    } else {
      reportError(
        new ValidationError({
          code: "INVALID_URL_PARAM",
          userMessage: {
            bn: "অবৈধ URL প্যারামিটার",
            en: "Invalid classId parameter",
          },
        }),
        "boundary.urlSearchParams",
      );
      return {};
    }
  }

  const rawTerm = params.get("term");
  if (rawTerm) {
    if (VALID_TERMS.has(rawTerm)) {
      out.term = rawTerm as "term1" | "term2" | "term3" | "annual";
    } else {
      return {};
    }
  }

  const rawRoll = params.get("roll");
  if (rawRoll) {
    const num = Number(rawRoll);
    if (Number.isInteger(num) && num >= 1 && num <= 9999) {
      out.roll = num;
    } else {
      return {};
    }
  }

  const rawStudent = (
    params.get("studentId") ??
    params.get("student") ??
    ""
  ).trim();
  if (rawStudent && rawStudent.length <= 128) {
    out.studentId = rawStudent;
  }

  const rawPhase = params.get("phase");
  if (rawPhase && VALID_PHASES.has(rawPhase)) {
    out.phase = rawPhase as "baseline" | "midline" | "endline";
  }

  const rawSubject = params.get("subject");
  if (rawSubject && VALID_SUBJECTS.has(rawSubject)) {
    out.subject = rawSubject as "bangla" | "math" | "english";
  }

  const rawQ = params.get("q");
  if (rawQ !== null && rawQ.length <= 120) {
    out.q = rawQ;
  }

  return out;
}

export function parseJsonBoundary(
  raw: string,
  labelBn = "JSON ডেটা সঠিক নয়",
): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    throw new ValidationError({
      code: "INVALID_JSON",
      userMessage: {
        bn: `${labelBn} — বৈধ JSON ফরম্যাট নয়`,
        en: `Malformed JSON (${labelBn})`,
      },
      cause: err,
    });
  }
}

export function readValidatedStorage<T>(params: {
  storage: Storage | undefined;
  key: string;
  validate: (val: unknown) => val is T;
  parseAsJson: boolean;
  source: string;
  removeOnInvalid?: boolean;
}): T | null {
  if (!params.storage) return null;
  let raw: string | null = null;
  try {
    raw = params.storage.getItem(params.key);
  } catch (err) {
    reportError(err, `${params.source}.getItem`, { key: params.key });
    return null;
  }
  if (raw === null) return null;

  let candidate: unknown = raw;
  if (params.parseAsJson) {
    try {
      candidate = JSON.parse(raw) as unknown;
    } catch (err) {
      reportError(
        new ValidationError({
          code: "INVALID_STORAGE_JSON",
          userMessage: {
            bn: `লোকাল স্টোরেজে সংরক্ষিত ${params.key} তথ্য বিকৃত`,
            en: `Corrupted JSON in storage key "${params.key}"`,
          },
          cause: err,
        }),
        `${params.source}.jsonParse`,
        { key: params.key },
      );
      if (params.removeOnInvalid) {
        try {
          params.storage.removeItem(params.key);
        } catch {
          // ignore cleanup failure
        }
      }
      return null;
    }
  }

  if (!params.validate(candidate)) {
    reportError(
      new ValidationError({
        code: "SCHEMA_VALIDATION_ERROR",
        userMessage: {
          bn: `লোকাল স্টোরেজ ডেটা সঠিক নয় (${params.key})`,
          en: `Invalid storage value for "${params.key}"`,
        },
      }),
      `${params.source}.schemaValidate`,
      { key: params.key },
    );
    if (params.removeOnInvalid) {
      try {
        params.storage.removeItem(params.key);
      } catch {
        // ignore cleanup failure
      }
    }
    return null;
  }

  return candidate;
}

export function isThemePreference(val: unknown): val is "light" | "dark" {
  return val === "light" || val === "dark";
}

export function isRecentSearches(val: unknown): val is string[] {
  return (
    Array.isArray(val) &&
    val.length <= 20 &&
    val.every((item) => typeof item === "string" && item.length <= 120)
  );
}
