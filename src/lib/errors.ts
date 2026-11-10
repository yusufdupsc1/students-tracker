// Structural handle on Zod validation errors so this eager module does not
// pull the full zod runtime into the initial bundle (budget guard).
export interface ZodIssueLike {
  readonly path: readonly PropertyKey[];
  readonly code: string;
  readonly message: string;
}

export interface ZodLikeError {
  readonly issues: readonly ZodIssueLike[];
}

export function isZodLikeError(err: unknown): err is ZodLikeError {
  return (
    err instanceof Error &&
    err.name === "ZodError" &&
    Array.isArray((err as { issues?: unknown }).issues)
  );
}

import {
  ConflictError as DomainConflictError,
  InvariantError,
  type DomainError,
} from "../domain/result";

export type AppErrorKind =
  "validation" | "authz" | "conflict" | "transient" | "not_found" | "fatal";

export interface UserMessage {
  readonly bn: string;
  readonly en: string;
}

export interface AppErrorOptions {
  readonly code: string;
  readonly userMessage: UserMessage;
  readonly context?: Readonly<Record<string, unknown>> | undefined;
  readonly cause?: unknown;
}

export interface StructuredErrorPayload {
  readonly kind: AppErrorKind;
  readonly code: string;
  readonly name: string;
  readonly message: string;
  readonly userMessage: UserMessage;
  readonly context: Readonly<Record<string, unknown>>;
}

function sanitizeContext(
  ctx?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  if (!ctx) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function isAppError(err: unknown): err is AppError {
  if (!(err instanceof Error)) return false;
  const candidate = err as Partial<AppError>;
  return (
    typeof candidate.kind === "string" &&
    typeof candidate.code === "string" &&
    typeof candidate.userMessage === "object" &&
    candidate.userMessage !== null &&
    typeof candidate.userMessage.bn === "string" &&
    typeof candidate.userMessage.en === "string"
  );
}

/**
 * Abstract base class for the application error taxonomy.
 * `[Symbol.hasInstance]` also recognizes taxonomy errors that extend domain
 * error classes (`ValidationError` -> `InvariantError`, `ConflictError` -> `DomainConflictError`).
 */
export abstract class AppError extends Error {
  abstract readonly kind: AppErrorKind;
  readonly code: string;
  readonly userMessage: UserMessage;
  readonly context: Readonly<Record<string, unknown>>;
  readonly cause?: unknown;

  protected constructor(opts: AppErrorOptions) {
    super(opts.userMessage.bn);
    if (opts.cause !== undefined) {
      this.cause = opts.cause;
    }
    this.code = opts.code;
    this.userMessage = opts.userMessage;
    this.context = sanitizeContext(opts.context);
  }

  static [Symbol.hasInstance](instance: unknown): boolean {
    if (typeof instance !== "object" || instance === null) return false;
    if (
      Function.prototype[Symbol.hasInstance].call(this, instance) &&
      this !== AppError
    ) {
      return true;
    }
    return isAppError(instance);
  }
}

export class ValidationError extends InvariantError {
  readonly kind = "validation" as const;
  readonly userMessage: UserMessage;
  readonly context: Readonly<Record<string, unknown>>;

  constructor(opts: AppErrorOptions) {
    super(opts.userMessage.bn, "INVARIANT_VIOLATION", opts.context);
    this.name = "ValidationError";
    Object.defineProperty(this, "code", {
      value: opts.code,
      writable: false,
      enumerable: true,
      configurable: true,
    });
    this.userMessage = opts.userMessage;
    this.context = sanitizeContext(opts.context);
  }

  static fromDomainError(
    error: DomainError,
    context?: Readonly<Record<string, unknown>>,
  ): ValidationError {
    return new ValidationError({
      code: error.code,
      userMessage: { bn: error.messageBn, en: error.messageEn },
      context: {
        ...(error.field ? { field: error.field } : {}),
        ...(error.details ?? {}),
        ...(context ?? {}),
      },
    });
  }

  static fromZodError(
    error: ZodLikeError,
    labelBn = "ইনপুট তথ্য সঠিক নয়",
    context?: Readonly<Record<string, unknown>>,
  ): ValidationError {
    const firstIssue = error.issues[0];
    const path = firstIssue?.path?.map(String).join(".") || "input";
    const issueMsg = firstIssue?.message ?? "Schema validation failed";
    return new ValidationError({
      code: "SCHEMA_VALIDATION_ERROR",
      userMessage: {
        bn: `${labelBn} (${path}: ${issueMsg})`,
        en: `Validation failed at "${path}": ${issueMsg}`,
      },
      context: {
        issueCount: error.issues.length,
        path,
        issues: error.issues.slice(0, 5).map((i) => ({
          path: i.path.map(String).join("."),
          code: i.code,
          message: i.message,
        })),
        ...(context ?? {}),
      },
      cause: error,
    });
  }
}

export class AuthzError extends AppError {
  readonly kind = "authz" as const;

  constructor(opts: AppErrorOptions) {
    super(opts);
    this.name = "AuthzError";
  }
}

export class ConflictError extends DomainConflictError {
  readonly kind = "conflict" as const;
  readonly userMessage: UserMessage;
  readonly context: Readonly<Record<string, unknown>>;

  constructor(
    opts: AppErrorOptions & {
      readonly resourceType?: string | undefined;
      readonly resourceId?: string | undefined;
      readonly expectedVersion?: number | undefined;
      readonly actualVersion?: number | undefined;
      readonly currentRecord?: unknown;
    },
  ) {
    super({
      resourceType: opts.resourceType ?? "record",
      resourceId: opts.resourceId ?? "unknown",
      expectedVersion: opts.expectedVersion ?? 0,
      actualVersion: opts.actualVersion ?? 0,
      currentRecord: opts.currentRecord,
      message: opts.userMessage.bn,
    });
    this.name = "ConflictError";
    Object.defineProperty(this, "code", {
      value: opts.code,
      writable: false,
      enumerable: true,
      configurable: true,
    });
    this.userMessage = opts.userMessage;
    this.context = sanitizeContext({
      ...(opts.resourceType ? { resourceType: opts.resourceType } : {}),
      ...(opts.resourceId ? { resourceId: opts.resourceId } : {}),
      ...(opts.expectedVersion !== undefined
        ? { expectedVersion: opts.expectedVersion }
        : {}),
      ...(opts.actualVersion !== undefined
        ? { actualVersion: opts.actualVersion }
        : {}),
      ...(opts.context ?? {}),
    });
  }

  static fromDomainConflict(
    err: DomainConflictError,
    context?: Readonly<Record<string, unknown>>,
  ): ConflictError {
    return new ConflictError({
      code: err.code,
      userMessage: {
        bn: err.message,
        en: `Version conflict on ${err.resourceType} (${err.resourceId}): expected v${err.expectedVersion}, actual v${err.actualVersion}.`,
      },
      resourceType: err.resourceType,
      resourceId: err.resourceId,
      expectedVersion: err.expectedVersion,
      actualVersion: err.actualVersion,
      currentRecord: err.currentRecord,
      context,
      cause: err,
    });
  }
}

export class TransientError extends AppError {
  readonly kind = "transient" as const;
  readonly retryAfterMs?: number | undefined;

  constructor(
    opts: AppErrorOptions & { readonly retryAfterMs?: number | undefined },
  ) {
    super(opts);
    this.name = "TransientError";
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export class NotFoundError extends AppError {
  readonly kind = "not_found" as const;

  constructor(opts: AppErrorOptions) {
    super(opts);
    this.name = "NotFoundError";
  }
}

export class FatalError extends AppError {
  readonly kind = "fatal" as const;

  constructor(opts: AppErrorOptions) {
    super(opts);
    this.name = "FatalError";
  }
}

/**
 * Maps any thrown value (domain errors, Zod validation, Dexie exceptions, network errors,
 * or untyped Error/strings) into the strict 6-class AppError taxonomy.
 */
export function normalizeToAppError(
  err: unknown,
  fallback?: {
    readonly code?: string | undefined;
    readonly defaultKind?: AppErrorKind | undefined;
    readonly userMessage?: UserMessage | undefined;
    readonly context?: Readonly<Record<string, unknown>> | undefined;
  },
): AppError {
  if (isAppError(err)) {
    return err;
  }

  if (err instanceof DomainConflictError) {
    return ConflictError.fromDomainConflict(err, fallback?.context);
  }

  if (err instanceof InvariantError) {
    return new ValidationError({
      code: err.code,
      userMessage: {
        bn: err.message,
        en: err.message,
      },
      context: { ...(err.details ?? {}), ...(fallback?.context ?? {}) },
      cause: err,
    });
  }

  if (isZodLikeError(err)) {
    return ValidationError.fromZodError(
      err,
      fallback?.userMessage?.bn ?? "তথ্য যাচাই ব্যর্থ হয়েছে",
      fallback?.context,
    );
  }

  const extraContext = fallback?.context ?? {};

  if (
    err instanceof Error ||
    (typeof DOMException !== "undefined" && err instanceof DOMException)
  ) {
    const anyShape = err as {
      name: string;
      message: string;
      code?: unknown;
      status?: unknown;
      isTimeout?: unknown;
      isNetworkError?: unknown;
      decision?: unknown;
    };

    if (err.name === "AuthzError" && typeof anyShape.code === "string") {
      return new AuthzError({
        code: anyShape.code,
        userMessage: { bn: err.message, en: err.message },
        context: extraContext,
        cause: err,
      });
    }

    if (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      anyShape.isTimeout === true ||
      anyShape.isNetworkError === true ||
      err.name === "QuotaExceededError"
    ) {
      return new TransientError({
        code:
          typeof anyShape.code === "string"
            ? anyShape.code
            : err.name.toUpperCase(),
        userMessage: {
          bn:
            err.name === "QuotaExceededError"
              ? "ডিভাইসের স্টোরেজ পূর্ণ — কিছু জায়গা খালি করে আবার চেষ্টা করুন"
              : "সংযোগ বা সময়সীমা ত্রুটি — অনুগ্রহ করে পুনরায় চেষ্টা করুন",
          en: err.message || "Transient operation error",
        },
        context: extraContext,
        cause: err,
      });
    }

    if (err.name === "ConstraintError") {
      return new ConflictError({
        code: "DB_CONSTRAINT_CONFLICT",
        userMessage: {
          bn: "একই তথ্য ইতিমধ্যেই সংরক্ষিত আছে (ডুপ্লিকেট বা সীমাবদ্ধতা)",
          en: err.message || "IndexedDB unique constraint violation",
        },
        context: extraContext,
        cause: err,
      });
    }

    if (
      err.name === "VersionError" ||
      err.name === "InvalidStateError" ||
      err.name === "SecurityError" ||
      err.name === "DataError"
    ) {
      return new FatalError({
        code: `DB_${err.name.toUpperCase()}`,
        userMessage: {
          bn: "ডাটাবেস বা ব্রাউজার নিরাপত্তা স্তরে মারাত্মক ত্রুটি হয়েছে",
          en: err.message || `Critical browser/database failure (${err.name})`,
        },
        context: { errorName: err.name, ...extraContext },
        cause: err,
      });
    }

    const msg = err.message || "অজানা ত্রুটি";
    if (/পাওয়া যায়নি|পাওয়া যায়নি|not found/i.test(msg)) {
      return new NotFoundError({
        code: fallback?.code ?? "NOT_FOUND",
        userMessage: { bn: msg, en: msg },
        context: extraContext,
        cause: err,
      });
    }

    if (fallback?.defaultKind === "validation") {
      return new ValidationError({
        code: fallback.code ?? "VALIDATION_ERROR",
        userMessage: fallback.userMessage ?? { bn: msg, en: msg },
        context: extraContext,
        cause: err,
      });
    }
    if (fallback?.defaultKind === "transient") {
      return new TransientError({
        code: fallback.code ?? "TRANSIENT_ERROR",
        userMessage: fallback.userMessage ?? { bn: msg, en: msg },
        context: extraContext,
        cause: err,
      });
    }

    return new FatalError({
      code:
        typeof anyShape.code === "string"
          ? anyShape.code
          : (fallback?.code ?? "UNEXPECTED_ERROR"),
      userMessage: fallback?.userMessage ?? {
        bn: msg,
        en: msg,
      },
      context: { errorName: err.name, ...extraContext },
      cause: err,
    });
  }

  const rawText = typeof err === "string" ? err : String(err);
  return new FatalError({
    code: fallback?.code ?? "UNEXPECTED_ERROR",
    userMessage: fallback?.userMessage ?? {
      bn: rawText || "অজানা সিস্টেম ত্রুটি ঘটেছে",
      en: rawText || "Unknown system error occurred",
    },
    context: extraContext,
    cause: err,
  });
}

export function serializeAppError(err: unknown): StructuredErrorPayload {
  const normalized = normalizeToAppError(err);
  return {
    kind: normalized.kind,
    code: normalized.code,
    name: normalized.name,
    message: normalized.message,
    userMessage: normalized.userMessage,
    context: normalized.context,
  };
}

/**
 * Ensures any rejection crossing a service boundary is wrapped in a canonical AppError subclass.
 */
export async function withServiceErrorBoundary<T>(
  operation: string,
  fn: () => Promise<T>,
  defaultKind: AppErrorKind = "validation",
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw normalizeToAppError(err, {
      defaultKind,
      context: { operation },
    });
  }
}
