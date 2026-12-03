/**
 * Pure error & result primitives for src/domain/.
 *
 * Zero React, zero Dexie, zero I/O.
 *
 * Distinction:
 * - Result<T, DomainError> is used for all user-facing, imported, or persistence
 *   boundary inputs where invalid values must fail deterministically without
 *   throwing uncaught exceptions.
 * - assertInvariant() throws InvariantError for programmer bugs / impossible
 *   internal states that should never occur once domain boundaries validate data.
 */

export type DomainErrorCode =
  | "MISSING_SCHOOL_ID"
  | "INVALID_ID"
  | "INVALID_DATE"
  | "FUTURE_DATE"
  | "INVALID_MARK"
  | "INVALID_ROLL"
  | "DUPLICATE_ROLL"
  | "INVALID_SUBJECT"
  | "DUPLICATE_SUBJECT_ID"
  | "INVALID_CLASS"
  | "CLASS_NOT_IN_SCHOOL"
  | "INVALID_STUDENT"
  | "INVALID_ATTENDANCE_PCT"
  | "INVALID_ATTENDANCE_STATUS"
  | "DUPLICATE_ATTENDANCE"
  | "INVALID_GRADE_ROW"
  | "INVALID_GRADE_SCALE"
  | "INVALID_TERM_WEIGHTS"
  | "INVALID_FLN_SUBJECT"
  | "INVALID_FLN_PHASE"
  | "INVALID_FLN_SCORE"
  | "INVALID_MTR_RECORD"
  | "INVALID_SCHOOL"
  | "INVALID_USER"
  | "INVALID_SNAPSHOT"
  | "INVALID_VERSION"
  | "INVALID_SYNC_OUTBOX"
  | "INVALID_SYNC_CONFLICT";

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly messageBn: string;
  readonly messageEn: string;
  readonly field?: string | undefined;
  readonly details?: Readonly<Record<string, unknown>> | undefined;
}

export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E = DomainError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function domainErr(
  code: DomainErrorCode,
  messageBn: string,
  messageEn: string,
  field?: string,
  details?: Readonly<Record<string, unknown>>,
): Result<never, DomainError> {
  return err({ code, messageBn, messageEn, field, details });
}

export function isOk<T, E>(
  result: Result<T, E>,
): result is { readonly ok: true; readonly value: T } {
  return result.ok;
}

export function isErr<T, E>(
  result: Result<T, E>,
): result is { readonly ok: false; readonly error: E } {
  return !result.ok;
}

export function unwrapOr<T, E>(result: Result<T, E>, fallback: T): T {
  return result.ok ? result.value : fallback;
}

/**
 * Thrown when a programmer invariant is violated or when an assertion
 * encounters an impossible internal state.
 */
export class InvariantError extends Error {
  readonly code: DomainErrorCode | "INVARIANT_VIOLATION";
  readonly details?: Readonly<Record<string, unknown>> | undefined;

  constructor(
    message: string,
    code: DomainErrorCode | "INVARIANT_VIOLATION" = "INVARIANT_VIOLATION",
    details?: Readonly<Record<string, unknown>> | undefined,
  ) {
    super(message);
    this.name = "InvariantError";
    this.code = code;
    this.details = details;
  }
}

/**
 * Throws InvariantError if condition is falsy.
 * Reserve for programmer bugs / unreachable states — use Result for user/boundary errors.
 */
export function assertInvariant(
  condition: unknown,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): asserts condition {
  if (!condition) {
    throw new InvariantError(message, "INVARIANT_VIOLATION", details);
  }
}

/**
 * Unwraps a Result<T, DomainError>, throwing InvariantError if it is an error.
 * Useful in Dexie persistence hooks and post-validation code paths where failure
 * must abort the operation immediately with a typed error.
 */
export function unwrapResult<T>(
  result: Result<T, DomainError>,
  context?: string,
): T {
  if (result.ok) return result.value;
  const prefix = context ? `[${context}] ` : "";
  throw new InvariantError(
    `${prefix}${result.error.messageBn} (${result.error.code}: ${result.error.messageEn})`,
    result.error.code,
    result.error.details,
  );
}

/**
 * Thrown when optimistic concurrency version check detects that a mutable record
 * was modified concurrently since the caller read it.
 */
export class ConflictError extends Error {
  readonly code = "VERSION_CONFLICT" as const;
  readonly resourceType: string;
  readonly resourceId: string;
  readonly expectedVersion: number;
  readonly actualVersion: number;
  readonly currentRecord?: unknown;

  constructor(params: {
    resourceType: string;
    resourceId: string;
    expectedVersion: number;
    actualVersion: number;
    currentRecord?: unknown;
    message?: string | undefined;
  }) {
    super(
      params.message ??
        `সংস্করণ দ্বন্দ্ব: ${params.resourceType} (${params.resourceId}) ইতিমধ্যেই হালনাগাদ হয়েছে (প্রত্যাশিত v${params.expectedVersion}, বর্তমান v${params.actualVersion})। অনুগ্রহ করে রিফ্রেশ করে আবার চেষ্টা করুন।`,
    );
    this.name = "ConflictError";
    this.resourceType = params.resourceType;
    this.resourceId = params.resourceId;
    this.expectedVersion = params.expectedVersion;
    this.actualVersion = params.actualVersion;
    this.currentRecord = params.currentRecord;
  }
}
