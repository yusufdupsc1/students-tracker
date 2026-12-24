import { z } from "zod";
import { reportError } from "./errorReporter";
import { ValidationError } from "./errors";

// ── Environment Variables Boundary ───────────────────────────────────────────

export const ViteEnvSchema = z
  .object({
    VITE_SUPABASE_URL: z
      .string()
      .optional()
      .transform((v) => (typeof v === "string" ? v.trim() : "")),
    VITE_SUPABASE_ANON_KEY: z
      .string()
      .optional()
      .transform((v) => (typeof v === "string" ? v.trim() : "")),
  })
  .superRefine((val, ctx) => {
    const hasUrl = val.VITE_SUPABASE_URL.length > 0;
    const hasKey = val.VITE_SUPABASE_ANON_KEY.length > 0;
    if (hasUrl && !hasKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["VITE_SUPABASE_ANON_KEY"],
        message:
          "VITE_SUPABASE_ANON_KEY must be set when VITE_SUPABASE_URL is configured",
      });
    }
    if (!hasUrl && hasKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["VITE_SUPABASE_URL"],
        message:
          "VITE_SUPABASE_URL must be set when VITE_SUPABASE_ANON_KEY is configured",
      });
    }
    if (hasUrl) {
      try {
        const parsed = new URL(val.VITE_SUPABASE_URL);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["VITE_SUPABASE_URL"],
            message: "VITE_SUPABASE_URL must use http:// or https://",
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["VITE_SUPABASE_URL"],
          message: "VITE_SUPABASE_URL is not a valid URL",
        });
      }
    }
  });

export interface ValidatedEnvConfig {
  readonly supabase: {
    readonly baseUrl: string;
    readonly anonKey: string;
  } | null;
}

export function validateEnvVars(
  rawEnv: Record<string, unknown>,
): ValidatedEnvConfig {
  const parsed = ViteEnvSchema.safeParse({
    VITE_SUPABASE_URL:
      typeof rawEnv.VITE_SUPABASE_URL === "string"
        ? rawEnv.VITE_SUPABASE_URL
        : undefined,
    VITE_SUPABASE_ANON_KEY:
      typeof rawEnv.VITE_SUPABASE_ANON_KEY === "string"
        ? rawEnv.VITE_SUPABASE_ANON_KEY
        : undefined,
  });

  if (!parsed.success) {
    throw ValidationError.fromZodError(
      parsed.error,
      "পরিবেশ ভেরিয়েবল (Env Vars) সঠিক নয়",
    );
  }

  const url = parsed.data.VITE_SUPABASE_URL.replace(/\/+$/, "");
  const anonKey = parsed.data.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return { supabase: null };
  }
  return {
    supabase: { baseUrl: url, anonKey },
  };
}

// ── URL Query Params Boundary ────────────────────────────────────────────────

export const AppSearchParamsSchema = z.object({
  classId: z.coerce.number().int().min(1).max(5).optional(),
  term: z.enum(["term1", "term2", "term3", "annual"]).optional(),
  roll: z.coerce.number().int().min(1).max(9999).optional(),
  studentId: z.string().trim().min(1).max(128).optional(),
  phase: z.enum(["baseline", "midline", "endline"]).optional(),
  subject: z.enum(["bangla", "math", "english"]).optional(),
  q: z.string().max(120).optional(),
});

export type ValidatedAppSearchParams = z.infer<typeof AppSearchParamsSchema>;

export function parseAppSearchParams(
  params: URLSearchParams,
): ValidatedAppSearchParams {
  const rawClass = params.get("classId") ?? params.get("class") ?? undefined;
  const rawStudent =
    params.get("studentId") ?? params.get("student") ?? undefined;
  const parsed = AppSearchParamsSchema.safeParse({
    classId: rawClass || undefined,
    term: params.get("term") || undefined,
    roll: params.get("roll") || undefined,
    studentId: rawStudent || undefined,
    phase: params.get("phase") || undefined,
    subject: params.get("subject") || undefined,
    q: params.get("q") || undefined,
  });
  if (!parsed.success) {
    reportError(
      ValidationError.fromZodError(parsed.error, "অবৈধ URL প্যারামিটার"),
      "boundary.urlSearchParams",
    );
    return {};
  }
  return parsed.data;
}

// ── localStorage / sessionStorage Boundaries ─────────────────────────────────

export const StoredSessionSchema = z.object({
  id: z.string().trim().min(1),
  email: z.string().trim().email(),
  lastAuth: z.string().trim().min(1).optional(),
});

export const LoginAttemptRecordSchema = z.object({
  count: z.number().int().min(0),
  lockUntil: z.number().min(0),
});

export const ThemePreferenceSchema = z.enum(["light", "dark"]);

export const BackupTimestampSchema = z
  .string()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: "Invalid ISO timestamp",
  });

export const SchoolIdStorageSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);

export const RecentSearchesSchema = z.array(z.string().max(120)).max(20);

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

export function readValidatedStorageValue<T>(params: {
  storage: Storage | undefined;
  key: string;
  schema: z.ZodType<T>;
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
        } catch (rmErr) {
          reportError(rmErr, `${params.source}.removeCorrupt`, {
            key: params.key,
          });
        }
      }
      return null;
    }
  }

  const res = params.schema.safeParse(candidate);
  if (!res.success) {
    reportError(
      ValidationError.fromZodError(
        res.error,
        `লোকাল স্টোরেজ ডেটা সঠিক নয় (${params.key})`,
      ),
      `${params.source}.schemaValidate`,
      { key: params.key },
    );
    if (params.removeOnInvalid) {
      try {
        params.storage.removeItem(params.key);
      } catch (rmErr) {
        reportError(rmErr, `${params.source}.removeInvalid`, {
          key: params.key,
        });
      }
    }
    return null;
  }

  return res.data;
}

// ── File Upload Metadata Boundary ────────────────────────────────────────────

export function validateUploadFileBoundary(
  file: { name: string; size: number },
  opts: {
    readonly allowedExtensions: readonly string[];
    readonly maxBytes?: number;
  },
): void {
  const maxBytes = opts.maxBytes ?? 20 * 1024 * 1024;
  if (file.size <= 0) {
    throw new ValidationError({
      code: "EMPTY_FILE",
      userMessage: {
        bn: "ফাইলটি খালি (০ বাইট) — বৈধ ফাইল নির্বাচন করুন",
        en: "Uploaded file is empty (0 bytes)",
      },
      context: { fileName: file.name, size: file.size },
    });
  }
  if (file.size > maxBytes) {
    throw new ValidationError({
      code: "FILE_TOO_LARGE",
      userMessage: {
        bn: "ফাইলের আকার অনুমোদিত সীমার চেয়ে বড়",
        en: `File size ${file.size} exceeds max ${maxBytes} bytes`,
      },
      context: { fileName: file.name, size: file.size, maxBytes },
    });
  }
  const lower = file.name.toLowerCase();
  if (
    !opts.allowedExtensions.some((ext) => lower.endsWith(ext.toLowerCase()))
  ) {
    throw new ValidationError({
      code: "INVALID_FILE_EXTENSION",
      userMessage: {
        bn: `অনুমোদিত ফাইল ধরন নয় (সমর্থিত: ${opts.allowedExtensions.join(", ")})`,
        en: `Unsupported file extension for "${file.name}"`,
      },
      context: { fileName: file.name, allowed: opts.allowedExtensions },
    });
  }
}

// ── Backup & Snapshot JSON Boundary ──────────────────────────────────────────

export const BackupBoundarySchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().min(1).optional(),
  school: z.record(z.string(), z.unknown()).optional(),
  gradingScale: z.array(z.record(z.string(), z.unknown())).default([]),
  classes: z.array(z.record(z.string(), z.unknown())).default([]),
  students: z.array(z.record(z.string(), z.unknown())).default([]),
  mtrRecords: z.array(z.record(z.string(), z.unknown())).default([]),
  flnPhases: z.array(z.record(z.string(), z.unknown())).default([]),
  attendance: z.array(z.record(z.string(), z.unknown())).optional(),
});

export type BackupBoundaryPayload = z.infer<typeof BackupBoundarySchema>;

export function parseBackupJsonBoundary(
  jsonText: string,
): BackupBoundaryPayload {
  const parsedJson = parseJsonBoundary(jsonText, "ব্যাকআপ ফাইল");
  const validated = BackupBoundarySchema.safeParse(parsedJson);
  if (!validated.success) {
    throw ValidationError.fromZodError(
      validated.error,
      "ব্যাকআপ ফাইলের গঠন সঠিক নয়",
    );
  }
  return validated.data;
}

// ── Supabase RPC & REST Response Boundaries ──────────────────────────────────

export const SupabaseErrorBodySchema = z
  .object({
    message: z.string().nullish(),
    error: z.string().nullish(),
    code: z.string().nullish(),
    details: z.string().nullish(),
    hint: z.string().nullish(),
    serverVersion: z.number().nullish(),
    serverRecord: z.record(z.string(), z.unknown()).nullish(),
  })
  .passthrough();

export const SupabasePushResponseSchema = z
  .object({
    applied: z.boolean().optional(),
    serverVersion: z.number().optional(),
    serverRecord: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const SupabaseRemoteRowSchema = z
  .object({
    id: z.string().min(1),
    version: z.number().optional(),
  })
  .passthrough();

export const SupabaseRemoteRowsSchema = z.array(SupabaseRemoteRowSchema);

export function parseSupabaseErrorBody(
  raw: unknown,
): z.infer<typeof SupabaseErrorBodySchema> {
  const res = SupabaseErrorBodySchema.safeParse(raw);
  return res.success ? res.data : {};
}

export function parseSupabasePushResponse(raw: unknown): {
  readonly applied: boolean;
  readonly serverVersion: number | undefined;
  readonly serverRecord: Record<string, unknown> | undefined;
} {
  const res = SupabasePushResponseSchema.safeParse(raw);
  if (!res.success) {
    throw ValidationError.fromZodError(
      res.error,
      "সার্ভার (Supabase) সিঙ্ক উত্তরটি প্রত্যাশিত গঠনে নেই",
    );
  }
  return {
    applied: res.data.applied !== false,
    serverVersion: res.data.serverVersion,
    serverRecord: res.data.serverRecord,
  };
}

export function parseSupabaseRemoteRows(
  raw: unknown,
): Array<
  Record<string, unknown> & { id: string; version?: number | undefined }
> {
  const res = SupabaseRemoteRowsSchema.safeParse(raw);
  if (!res.success) {
    throw ValidationError.fromZodError(
      res.error,
      "সার্ভার থেকে পাওয়া রেকর্ডের গঠন সঠিক নয়",
    );
  }
  return res.data;
}
