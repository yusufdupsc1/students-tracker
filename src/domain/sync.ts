/**
 * Pure Offline Sync, Outbox, Retry/Backoff, Circuit Breaker & ADR-003 Conflict Domain Logic.
 *
 * Strictly zero React, zero Dexie, zero fetch/window I/O.
 */

import { isUuid } from "./ids";
import { validateSchoolId } from "./invariants";
import { domainErr, ok, type DomainError, type Result } from "./result";

export type SyncOutboxStatus = "pending" | "inflight" | "failed" | "dead";

export type SyncEntity =
  | "student"
  | "marks"
  | "attendance"
  | "fln"
  | "mtr"
  | "school"
  | "grading_scale"
  | "classes"
  | "user"
  | "batch_import";

export type SyncOperation = "upsert" | "delete" | "batch_import";

export interface SyncOutboxRecord {
  opId: string;
  schoolId: string;
  actorId: string;
  entity: SyncEntity;
  entityId: string;
  classId?: number | undefined;
  operation: SyncOperation;
  baseVersion?: number | undefined;
  /** Baseline field values observed locally before the edit (for 3-way field merge). */
  baseSnapshot?: Record<string, unknown> | undefined;
  payload: Record<string, unknown>;
  status: SyncOutboxStatus;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string | undefined;
  lastErrorCode?: string | undefined;
  createdAt: string;
  updatedAt: string;
}

export type SyncConflictStatus =
  "unresolved" | "resolved_local" | "resolved_remote";

export interface SyncConflictRecord {
  id: string;
  schoolId: string;
  opId: string;
  entity: SyncEntity;
  entityId: string;
  classId?: number | undefined;
  fieldPath: string;
  fieldLabelBn: string;
  entityNameBn: string;
  localValue: unknown;
  remoteValue: unknown;
  baseVersion?: number | undefined;
  serverVersion?: number | undefined;
  localAuthorId: string;
  remoteAuthorBn: string;
  localTimestamp: string;
  remoteTimestamp: string;
  localPayload: Record<string, unknown>;
  remoteRecord: Record<string, unknown>;
  status: SyncConflictStatus;
  createdAt: string;
  resolvedAt?: string | undefined;
}

const VALID_ENTITIES: ReadonlySet<string> = new Set([
  "student",
  "marks",
  "attendance",
  "fln",
  "mtr",
  "school",
  "grading_scale",
  "classes",
  "user",
  "batch_import",
]);

/**
 * Entities supported by the Supabase `public.apply_sync_mutation` RPC.
 * Local-only entities (`grading_scale`, `classes`, `user`, `batch_import`)
 * must not be pushed to the RPC (which rejects them with SQLSTATE 0A000).
 */
export const REMOTE_SYNC_ENTITIES: ReadonlySet<SyncEntity> =
  new Set<SyncEntity>([
    "student",
    "marks",
    "attendance",
    "fln",
    "mtr",
    "school",
  ]);

export function isRemoteSyncEntity(entity: SyncEntity): boolean {
  return REMOTE_SYNC_ENTITIES.has(entity);
}

const VALID_OPERATIONS: ReadonlySet<string> = new Set([
  "upsert",
  "delete",
  "batch_import",
]);

const VALID_OUTBOX_STATUSES: ReadonlySet<string> = new Set([
  "pending",
  "inflight",
  "failed",
  "dead",
]);

const VALID_CONFLICT_STATUSES: ReadonlySet<string> = new Set([
  "unresolved",
  "resolved_local",
  "resolved_remote",
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function validateSyncOutboxRecord(
  raw: unknown,
): Result<SyncOutboxRecord, DomainError> {
  if (!isPlainObject(raw)) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "সিঙ্ক আউটবক্স রেকর্ড অবশ্যই অবজেক্ট হতে হবে",
      "SyncOutbox must be an object",
    );
  }
  const schoolRes = validateSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;

  if (typeof raw.opId !== "string" || !isUuid(raw.opId)) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "আউটবক্স opId অবশ্যই বৈধ UUID হতে হবে",
      "SyncOutbox.opId must be a valid UUID",
      "opId",
    );
  }
  if (typeof raw.actorId !== "string" || raw.actorId.trim() === "") {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "actorId আবশ্যক",
      "SyncOutbox.actorId is required",
      "actorId",
    );
  }
  if (typeof raw.entity !== "string" || !VALID_ENTITIES.has(raw.entity)) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "অবৈধ সিঙ্ক এন্টিটি ধরন",
      "SyncOutbox.entity is invalid",
      "entity",
    );
  }
  if (typeof raw.entityId !== "string" || raw.entityId.trim() === "") {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "entityId আবশ্যক",
      "SyncOutbox.entityId is required",
      "entityId",
    );
  }
  if (
    typeof raw.operation !== "string" ||
    !VALID_OPERATIONS.has(raw.operation)
  ) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "অবৈধ সিঙ্ক অপারেশন",
      "SyncOutbox.operation is invalid",
      "operation",
    );
  }
  if (!isPlainObject(raw.payload)) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "আউটবক্স পেলোড অবশ্যই অবজেক্ট হতে হবে",
      "SyncOutbox.payload must be an object",
      "payload",
    );
  }
  if (
    typeof raw.status !== "string" ||
    !VALID_OUTBOX_STATUSES.has(raw.status)
  ) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "অবৈধ আউটবক্স স্ট্যাটাস",
      "SyncOutbox.status is invalid",
      "status",
    );
  }
  if (
    typeof raw.attempts !== "number" ||
    !Number.isInteger(raw.attempts) ||
    raw.attempts < 0
  ) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "attempts অবশ্যই অ-ঋণাত্মক পূর্ণসংখ্যা হতে হবে",
      "SyncOutbox.attempts must be a non-negative integer",
      "attempts",
    );
  }
  if (
    typeof raw.nextAttemptAt !== "number" ||
    !Number.isFinite(raw.nextAttemptAt) ||
    raw.nextAttemptAt < 0
  ) {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "nextAttemptAt অবশ্যই বৈধ সময় হতে হবে",
      "SyncOutbox.nextAttemptAt must be a finite timestamp",
      "nextAttemptAt",
    );
  }
  if (typeof raw.createdAt !== "string" || raw.createdAt.trim() === "") {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "createdAt আবশ্যক",
      "SyncOutbox.createdAt is required",
      "createdAt",
    );
  }
  if (typeof raw.updatedAt !== "string" || raw.updatedAt.trim() === "") {
    return domainErr(
      "INVALID_SYNC_OUTBOX",
      "updatedAt আবশ্যক",
      "SyncOutbox.updatedAt is required",
      "updatedAt",
    );
  }

  return ok({
    ...(raw as unknown as SyncOutboxRecord),
    schoolId: schoolRes.value,
    opId: raw.opId.trim(),
    actorId: raw.actorId.trim(),
    entityId: raw.entityId.trim(),
  });
}

export function validateSyncConflictRecord(
  raw: unknown,
): Result<SyncConflictRecord, DomainError> {
  if (!isPlainObject(raw)) {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "দ্বন্দ্ব রেকর্ড অবশ্যই অবজেক্ট হতে হবে",
      "SyncConflict must be an object",
    );
  }
  const schoolRes = validateSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;

  if (typeof raw.id !== "string" || raw.id.trim() === "") {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "দ্বন্দ্ব আইডি আবশ্যক",
      "SyncConflict.id is required",
      "id",
    );
  }
  if (typeof raw.opId !== "string" || !isUuid(raw.opId)) {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "দ্বন্দ্ব opId অবশ্যই বৈধ UUID হতে হবে",
      "SyncConflict.opId must be a valid UUID",
      "opId",
    );
  }
  if (typeof raw.entity !== "string" || !VALID_ENTITIES.has(raw.entity)) {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "অবৈধ দ্বন্দ্ব এন্টিটি ধরন",
      "SyncConflict.entity is invalid",
      "entity",
    );
  }
  if (typeof raw.entityId !== "string" || raw.entityId.trim() === "") {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "entityId আবশ্যক",
      "SyncConflict.entityId is required",
      "entityId",
    );
  }
  if (typeof raw.fieldPath !== "string" || raw.fieldPath.trim() === "") {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "fieldPath আবশ্যক",
      "SyncConflict.fieldPath is required",
      "fieldPath",
    );
  }
  if (
    typeof raw.status !== "string" ||
    !VALID_CONFLICT_STATUSES.has(raw.status)
  ) {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "অবৈধ দ্বন্দ্ব স্ট্যাটাস",
      "SyncConflict.status is invalid",
      "status",
    );
  }
  if (!isPlainObject(raw.localPayload) || !isPlainObject(raw.remoteRecord)) {
    return domainErr(
      "INVALID_SYNC_CONFLICT",
      "localPayload ও remoteRecord অবশ্যই অবজেক্ট হতে হবে",
      "localPayload and remoteRecord must be objects",
    );
  }
  return ok({
    ...(raw as unknown as SyncConflictRecord),
    schoolId: schoolRes.value,
  });
}

// ── Error Classification ──────────────────────────────────────────────────────

export type SyncErrorCategory = "transient" | "permanent" | "conflict";

export interface SyncErrorInput {
  readonly status?: number | undefined;
  readonly code?: string | undefined;
  readonly sqlState?: string | undefined;
  readonly message?: string | undefined;
  readonly name?: string | undefined;
  readonly retryAfterHeader?: string | null | undefined;
  readonly isTimeout?: boolean | undefined;
  readonly isNetworkError?: boolean | undefined;
}

export interface SyncErrorClassification {
  readonly category: SyncErrorCategory;
  readonly code: string;
  readonly message: string;
  readonly retryAfterMs?: number | undefined;
  readonly isAuthError: boolean;
}

const PERMANENT_SQL_STATES = new Set([
  "0A000", // feature_not_supported (unsupported sync entity)
  "42501", // insufficient_privilege / RLS
  "22P02", // invalid_text_representation
  "23502", // not_null_violation
  "23503", // foreign_key_violation
  "23514", // check_violation
  "42601", // syntax_error
]);

export function parseRetryAfterMs(
  header: string | null | undefined,
  nowMs = Date.now(),
): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (trimmed === "") return undefined;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number(trimmed);
    return Number.isFinite(secs) && secs >= 0 ? secs * 1000 : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - nowMs);
  }
  return undefined;
}

export function classifySyncError(
  input: SyncErrorInput,
  nowMs = Date.now(),
): SyncErrorClassification {
  const status = input.status;
  const code = (input.code ?? "").trim();
  const sqlState = (input.sqlState ?? "").trim();
  const name = (input.name ?? "").trim();
  const message =
    (input.message ?? "").trim() ||
    (status ? `HTTP ${status}` : "Unknown sync error");
  const retryAfterMs = parseRetryAfterMs(input.retryAfterHeader, nowMs);

  // Explicit Conflict (HTTP 409, version conflict, or SQL unique constraint 23505).
  // Postgres 23503 (foreign_key_violation) is also returned as HTTP 409 by PostgREST
  // but is a missing parent dependency (permanent), NOT a version conflict.
  if (
    sqlState !== "23503" &&
    (status === 409 ||
      code === "VERSION_CONFLICT" ||
      code === "CONFLICT" ||
      sqlState === "23505")
  ) {
    return {
      category: "conflict",
      code: code || (status === 409 ? "HTTP_409" : "SQL_23505"),
      message,
      isAuthError: false,
    };
  }

  // Transient: Abort/Timeout, Network offline/socket, HTTP 408 / 429 / 5xx
  if (
    input.isTimeout ||
    input.isNetworkError ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    status === 408 ||
    status === 429 ||
    (typeof status === "number" && status >= 500 && status <= 599) ||
    /failed to fetch|networkerror|network request failed|timed out|timeout|econnreset|enotfound|etimedout/i.test(
      message,
    )
  ) {
    return {
      category: "transient",
      code:
        code ||
        (input.isTimeout || name === "AbortError" || name === "TimeoutError"
          ? "TIMEOUT"
          : typeof status === "number"
            ? `HTTP_${status}`
            : "NETWORK_ERROR"),
      message,
      retryAfterMs,
      isAuthError: false,
    };
  }

  // Permanent: 4xx validation/authz/schema errors, permanent SQLSTATEs, invalid local payload
  const isAuthError = status === 401 || status === 403 || sqlState === "42501";
  if (
    (typeof status === "number" && status >= 400 && status < 500) ||
    PERMANENT_SQL_STATES.has(sqlState) ||
    code === "INVALID_PAYLOAD" ||
    code === "AUTHZ_ERROR" ||
    code === "PERMANENT_VALIDATION" ||
    code === "CONFIG_ERROR" ||
    code === "UNSUPPORTED_SYNC_ENTITY"
  ) {
    return {
      category: "permanent",
      code:
        code ||
        (sqlState
          ? `SQL_${sqlState}`
          : status
            ? `HTTP_${status}`
            : "PERMANENT"),
      message,
      isAuthError,
    };
  }

  // Unknown non-classified error defaults safely to transient (bounded by maxAttempts -> dead)
  return {
    category: "transient",
    code: code || "UNKNOWN_TRANSIENT",
    message,
    retryAfterMs,
    isAuthError: false,
  };
}

// ── Exponential Backoff with FULL Jitter ─────────────────────────────────────

export interface RetryPolicyConfig {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly maxAttempts: number;
  readonly reconnectJitterMaxMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicyConfig = {
  baseDelayMs: 1_000,
  maxDelayMs: 5 * 60 * 1_000, // 5 minutes cap
  maxAttempts: 6,
  reconnectJitterMaxMs: 3_000,
};

/**
 * Exponential backoff with FULL jitter:
 * `cap = min(maxDelayMs, baseDelayMs * 2^attempts)`
 * `jittered = floor(random() * cap)`
 * Always honors `retryAfterMs` when server returns `Retry-After`.
 */
export function computeRetryDelayMs(params: {
  attempts: number;
  retryAfterMs?: number | undefined;
  config?: Partial<RetryPolicyConfig> | undefined;
  random?: (() => number) | undefined;
}): number {
  const cfg = { ...DEFAULT_RETRY_POLICY, ...params.config };
  const attemptExp = Math.max(0, Math.min(30, Math.floor(params.attempts)));
  const ceiling = Math.min(
    cfg.maxDelayMs,
    cfg.baseDelayMs * Math.pow(2, attemptExp),
  );
  const rand = params.random ?? Math.random;
  const r = Math.min(0.999999999, Math.max(0, rand()));
  const fullJitter = Math.floor(r * ceiling);
  return Math.max(fullJitter, params.retryAfterMs ?? 0);
}

/** Random staggered drain delay on reconnect to avoid client thundering herd. */
export function computeReconnectDrainJitterMs(
  maxJitterMs = DEFAULT_RETRY_POLICY.reconnectJitterMaxMs,
  random: () => number = Math.random,
): number {
  const clamped = Math.max(0, maxJitterMs);
  const r = Math.min(0.999999999, Math.max(0, random()));
  return Math.floor(r * clamped);
}

// ── Circuit Breaker State Machine ────────────────────────────────────────────

export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitBreakerConfig {
  readonly failureThreshold: number;
  readonly openDurationMs: number;
}

export const DEFAULT_CIRCUIT_BREAKER_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  openDurationMs: 30_000,
};

export interface CircuitBreakerSnapshot {
  readonly state: CircuitState;
  readonly consecutiveFailures: number;
  readonly openedAtMs: number | null;
  readonly nextProbeAtMs: number | null;
}

export class CircuitBreaker {
  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAtMs: number | null = null;
  private nextProbeAtMs: number | null = null;
  private halfOpenProbeInFlight = false;
  private readonly cfg: CircuitBreakerConfig;

  constructor(config?: Partial<CircuitBreakerConfig>) {
    this.cfg = {
      failureThreshold: Math.max(
        1,
        config?.failureThreshold ??
          DEFAULT_CIRCUIT_BREAKER_CONFIG.failureThreshold,
      ),
      openDurationMs: Math.max(
        1,
        config?.openDurationMs ?? DEFAULT_CIRCUIT_BREAKER_CONFIG.openDurationMs,
      ),
    };
  }

  getSnapshot(nowMs = Date.now()): CircuitBreakerSnapshot {
    if (
      this.state === "open" &&
      this.nextProbeAtMs !== null &&
      nowMs >= this.nextProbeAtMs
    ) {
      return {
        state: "half_open",
        consecutiveFailures: this.consecutiveFailures,
        openedAtMs: this.openedAtMs,
        nextProbeAtMs: this.nextProbeAtMs,
      };
    }
    return {
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      openedAtMs: this.openedAtMs,
      nextProbeAtMs: this.nextProbeAtMs,
    };
  }

  canAttempt(nowMs = Date.now()): boolean {
    if (this.state === "closed") return true;
    if (this.state === "open") {
      if (this.nextProbeAtMs !== null && nowMs >= this.nextProbeAtMs) {
        this.state = "half_open";
        this.halfOpenProbeInFlight = true;
        return true;
      }
      return false;
    }
    // half_open allows only 1 concurrent probe
    if (!this.halfOpenProbeInFlight) {
      this.halfOpenProbeInFlight = true;
      return true;
    }
    return false;
  }

  recordSuccess(): CircuitBreakerSnapshot {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
    this.nextProbeAtMs = null;
    this.halfOpenProbeInFlight = false;
    return this.getSnapshot();
  }

  recordFailure(nowMs = Date.now()): CircuitBreakerSnapshot {
    this.consecutiveFailures += 1;
    if (
      this.state === "half_open" ||
      this.consecutiveFailures >= this.cfg.failureThreshold
    ) {
      this.state = "open";
      this.openedAtMs = nowMs;
      this.nextProbeAtMs = nowMs + this.cfg.openDurationMs;
      this.halfOpenProbeInFlight = false;
    }
    return this.getSnapshot(nowMs);
  }

  reset(): void {
    this.recordSuccess();
  }
}

// ── Conflict Resolution Policy per ADR-003 ───────────────────────────────────

export interface ConflictFieldEntry {
  readonly fieldPath: string;
  readonly fieldLabelBn: string;
  readonly localValue: unknown;
  readonly remoteValue: unknown;
}

export type ConflictPolicyOutcome =
  | {
      readonly kind: "converged";
      readonly resolvedPayload: Record<string, unknown>;
    }
  | {
      readonly kind: "auto_merged";
      readonly mergedPayload: Record<string, unknown>;
      readonly serverVersion?: number | undefined;
      readonly mergedFields: readonly string[];
    }
  | {
      readonly kind: "lww_local";
      readonly resolvedPayload: Record<string, unknown>;
      readonly serverVersion?: number | undefined;
    }
  | {
      readonly kind: "lww_remote";
      readonly remoteRecord: Record<string, unknown>;
    }
  | {
      readonly kind: "manual";
      readonly conflicts: readonly ConflictFieldEntry[];
      readonly serverVersion?: number | undefined;
    };

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== typeof b ||
    a === null ||
    b === null ||
    typeof a !== "object"
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => deepEqual(objA[k], objB[k]));
}

function mergeRecordMap(params: {
  baseMap: Record<string, unknown>;
  localMap: Record<string, unknown>;
  remoteMap: Record<string, unknown>;
  prefix: string;
  labelPrefix: string;
}): {
  merged: Record<string, unknown>;
  mergedKeys: string[];
  conflicts: ConflictFieldEntry[];
} {
  const { baseMap, localMap, remoteMap, prefix, labelPrefix } = params;
  const allKeys = new Set([
    ...Object.keys(baseMap),
    ...Object.keys(localMap),
    ...Object.keys(remoteMap),
  ]);
  const merged: Record<string, unknown> = { ...remoteMap };
  const mergedKeys: string[] = [];
  const conflicts: ConflictFieldEntry[] = [];

  for (const key of allKeys) {
    const baseVal = baseMap[key];
    const localVal = localMap[key];
    const remoteVal = remoteMap[key];

    const localChanged = !deepEqual(localVal, baseVal);
    const remoteChanged = !deepEqual(remoteVal, baseVal);

    if (localChanged && !remoteChanged) {
      merged[key] = localVal;
      mergedKeys.push(`${prefix}.${key}`);
    } else if (!localChanged && remoteChanged) {
      merged[key] = remoteVal;
    } else if (localChanged && remoteChanged) {
      if (deepEqual(localVal, remoteVal)) {
        merged[key] = localVal;
      } else {
        conflicts.push({
          fieldPath: `${prefix}.${key}`,
          fieldLabelBn: `${labelPrefix} — ${key}`,
          localValue: localVal ?? null,
          remoteValue: remoteVal ?? null,
        });
      }
    }
  }

  return { merged, mergedKeys, conflicts };
}

const SAFE_SCHOOL_LWW_FIELDS = new Set([
  "name",
  "village",
  "postOffice",
  "upazila",
  "district",
  "headTeacher",
  "classTeacher",
  "eiin",
  "established",
  "phone",
  "email",
  "logoDataUrl",
]);

const FIELD_LABELS_BN: Record<string, string> = {
  name: "নাম",
  roll: "রোল",
  classId: "শ্রেণি",
  guardian: "অভিভাবকের নাম",
  village: "গ্রাম",
  attendance: "উপস্থিতি %",
  status: "হাজিরার অবস্থা",
  banglaReading: "বাংলা পঠন",
  mathFourRules: "গণিত চার নিয়ম",
  englishReading: "ইংরেজি পঠন",
  role: "ভূমিকা",
  approved: "অনুমোদন",
  assignedClassIds: "নির্ধারিত শ্রেণি",
  termWeights: "প্রান্তিক ওজন",
  subjects: "বিষয় তালিকা",
};

function labelForField(field: string): string {
  return FIELD_LABELS_BN[field] ?? field;
}

/**
 * Pure ADR-003 conflict resolution policy:
 * - Server-version check + timestamp-safe metadata LWW (`school` profile text)
 * - Field/cell-level 3-way auto-merge for marks (`marks`, `termMarks`) and FLN rubric `scores`
 * - Disjoint student/MTR field merges
 * - Manual-resolve queue for any same-cell/academic divergence (NEVER silently drops local edits)
 */
export function resolveSyncConflictPolicy(params: {
  entity: SyncEntity;
  operation: SyncOperation;
  localPayload: Record<string, unknown>;
  baseSnapshot?: Record<string, unknown> | undefined;
  remoteRecord: Record<string, unknown>;
  localTimestamp: string;
  remoteTimestamp?: string | undefined;
  serverVersion?: number | undefined;
  actorRole?: string | undefined;
}): ConflictPolicyOutcome {
  const {
    entity,
    operation,
    localPayload,
    baseSnapshot = {},
    remoteRecord,
    localTimestamp,
    remoteTimestamp,
    serverVersion,
    actorRole,
  } = params;

  // Delete vs remote edits policy
  if (operation === "delete") {
    const remoteTs = remoteTimestamp ? Date.parse(remoteTimestamp) : 0;
    const localTs = Date.parse(localTimestamp) || 0;
    if (
      remoteTs > localTs &&
      actorRole !== "admin" &&
      (entity === "student" || entity === "marks" || entity === "fln")
    ) {
      return {
        kind: "manual",
        serverVersion,
        conflicts: [
          {
            fieldPath: "deletedAt",
            fieldLabelBn: "রেকর্ড মুছে ফেলা বনাম সম্পাদনা",
            localValue: "মুছে ফেলা হয়েছে",
            remoteValue: "সার্ভারে হালনাগাদ করা হয়েছে",
          },
        ],
      };
    }
    return {
      kind: "lww_local",
      resolvedPayload: { ...localPayload, version: serverVersion },
      serverVersion,
    };
  }

  // School profile: LWW on safe text metadata when admin edits; protect grading weights/cutoffs
  if (entity === "school") {
    const protectedFields = ["termWeights", "atRiskCutoff", "onTrackCutoff"];
    const manualConflicts: ConflictFieldEntry[] = [];
    for (const f of protectedFields) {
      const localChanged = !deepEqual(localPayload[f], baseSnapshot[f]);
      const remoteChanged = !deepEqual(remoteRecord[f], baseSnapshot[f]);
      if (
        localChanged &&
        remoteChanged &&
        !deepEqual(localPayload[f], remoteRecord[f])
      ) {
        manualConflicts.push({
          fieldPath: f,
          fieldLabelBn: labelForField(f),
          localValue: localPayload[f] ?? null,
          remoteValue: remoteRecord[f] ?? null,
        });
      }
    }
    if (manualConflicts.length > 0) {
      return { kind: "manual", conflicts: manualConflicts, serverVersion };
    }

    const remoteTs = remoteTimestamp ? Date.parse(remoteTimestamp) : 0;
    const localTs = Date.parse(localTimestamp) || 0;
    if (remoteTs > localTs) {
      return { kind: "lww_remote", remoteRecord };
    }

    const merged: Record<string, unknown> = { ...remoteRecord };
    for (const f of Object.keys(localPayload)) {
      if (
        SAFE_SCHOOL_LWW_FIELDS.has(f) ||
        protectedFields.includes(f) ||
        !deepEqual(localPayload[f], baseSnapshot[f])
      ) {
        merged[f] = localPayload[f];
      }
    }
    return {
      kind: "lww_local",
      resolvedPayload: { ...merged, version: serverVersion },
      serverVersion,
    };
  }

  // Academic marks & student fields: 3-way cell-level merge
  if (entity === "student" || entity === "marks") {
    const merged: Record<string, unknown> = { ...remoteRecord };
    const mergedFields: string[] = [];
    const conflicts: ConflictFieldEntry[] = [];

    const scalarFields = [
      "classId",
      "roll",
      "name",
      "guardian",
      "village",
      "attendance",
      "section",
      "group",
      "gender",
      "dob",
      "phone",
      "bloodGroup",
      "religion",
      "address",
    ];

    for (const field of scalarFields) {
      const baseVal = baseSnapshot[field];
      const localVal = localPayload[field];
      const remoteVal = remoteRecord[field];
      const localChanged = !deepEqual(localVal, baseVal);
      const remoteChanged = !deepEqual(remoteVal, baseVal);
      if (localChanged && !remoteChanged) {
        merged[field] = localVal;
        mergedFields.push(field);
      } else if (
        localChanged &&
        remoteChanged &&
        !deepEqual(localVal, remoteVal)
      ) {
        conflicts.push({
          fieldPath: field,
          fieldLabelBn: labelForField(field),
          localValue: localVal ?? "",
          remoteValue: remoteVal ?? "",
        });
      }
    }

    const baseMarks = isPlainObject(baseSnapshot.marks)
      ? baseSnapshot.marks
      : {};
    const localMarks = isPlainObject(localPayload.marks)
      ? localPayload.marks
      : {};
    const remoteMarks = isPlainObject(remoteRecord.marks)
      ? remoteRecord.marks
      : {};

    const marksMerge = mergeRecordMap({
      baseMap: baseMarks,
      localMap: localMarks,
      remoteMap: remoteMarks,
      prefix: "marks",
      labelPrefix: "প্রাপ্ত নম্বর",
    });
    merged.marks = marksMerge.merged;
    mergedFields.push(...marksMerge.mergedKeys);
    conflicts.push(...marksMerge.conflicts);

    const baseTermMarks = isPlainObject(baseSnapshot.termMarks)
      ? baseSnapshot.termMarks
      : {};
    const localTermMarks = isPlainObject(localPayload.termMarks)
      ? localPayload.termMarks
      : {};
    const remoteTermMarks = isPlainObject(remoteRecord.termMarks)
      ? remoteRecord.termMarks
      : {};

    const mergedTermMarks: Record<string, unknown> = { ...remoteTermMarks };
    for (const term of ["term1", "term2", "term3"] as const) {
      const termMerge = mergeRecordMap({
        baseMap: isPlainObject(baseTermMarks[term]) ? baseTermMarks[term] : {},
        localMap: isPlainObject(localTermMarks[term])
          ? localTermMarks[term]
          : {},
        remoteMap: isPlainObject(remoteTermMarks[term])
          ? remoteTermMarks[term]
          : {},
        prefix: `termMarks.${term}`,
        labelPrefix: `${term} নম্বর`,
      });
      mergedTermMarks[term] = termMerge.merged;
      mergedFields.push(...termMerge.mergedKeys);
      conflicts.push(...termMerge.conflicts);
    }
    merged.termMarks = mergedTermMarks;

    if (conflicts.length > 0) {
      return { kind: "manual", conflicts, serverVersion };
    }
    if (mergedFields.length === 0) {
      return { kind: "converged", resolvedPayload: remoteRecord };
    }
    return {
      kind: "auto_merged",
      mergedPayload: { ...merged, version: serverVersion },
      serverVersion,
      mergedFields,
    };
  }

  // FLN rubric scores: skill-level 3-way merge
  if (entity === "fln") {
    const baseScores = isPlainObject(baseSnapshot.scores)
      ? baseSnapshot.scores
      : {};
    const localScores = isPlainObject(localPayload.scores)
      ? localPayload.scores
      : {};
    const remoteScores = isPlainObject(remoteRecord.scores)
      ? remoteRecord.scores
      : {};

    const scoreMerge = mergeRecordMap({
      baseMap: baseScores,
      localMap: localScores,
      remoteMap: remoteScores,
      prefix: "scores",
      labelPrefix: "FLN দক্ষতা",
    });

    if (scoreMerge.conflicts.length > 0) {
      return {
        kind: "manual",
        conflicts: scoreMerge.conflicts,
        serverVersion,
      };
    }
    if (scoreMerge.mergedKeys.length === 0) {
      return { kind: "converged", resolvedPayload: remoteRecord };
    }
    return {
      kind: "auto_merged",
      mergedPayload: {
        ...remoteRecord,
        ...localPayload,
        scores: scoreMerge.merged,
        version: serverVersion,
      },
      serverVersion,
      mergedFields: scoreMerge.mergedKeys,
    };
  }

  // Attendance: Last-Write-Wins (LWW) by timestamp so multi-device same-day taps converge seamlessly
  if (entity === "attendance") {
    if (localPayload.status === remoteRecord.status) {
      return { kind: "converged", resolvedPayload: remoteRecord };
    }
    const remoteTs = remoteTimestamp ? Date.parse(remoteTimestamp) : 0;
    const localTs = Date.parse(localTimestamp) || 0;
    if (remoteTs > localTs) {
      return { kind: "lww_remote", remoteRecord };
    }
    return {
      kind: "lww_local",
      resolvedPayload: {
        ...remoteRecord,
        ...localPayload,
        id: remoteRecord.id ?? localPayload.id,
        version: serverVersion,
      },
      serverVersion,
    };
  }

  // MTR / Classes / GradingScale / User: disjoint field merge or manual queue
  const ignore = new Set(["version", "updatedAt", "createdAt", "opId"]);
  const allFields = new Set([
    ...Object.keys(localPayload),
    ...Object.keys(remoteRecord),
  ]);
  const merged: Record<string, unknown> = { ...remoteRecord };
  const mergedFields: string[] = [];
  const conflicts: ConflictFieldEntry[] = [];

  for (const field of allFields) {
    if (ignore.has(field)) continue;
    const baseVal = baseSnapshot[field];
    const localVal = localPayload[field];
    const remoteVal = remoteRecord[field];
    const localChanged = !deepEqual(localVal, baseVal);
    const remoteChanged = !deepEqual(remoteVal, baseVal);

    if (localChanged && !remoteChanged) {
      merged[field] = localVal;
      mergedFields.push(field);
    } else if (
      localChanged &&
      remoteChanged &&
      !deepEqual(localVal, remoteVal)
    ) {
      conflicts.push({
        fieldPath: field,
        fieldLabelBn: labelForField(field),
        localValue: localVal ?? null,
        remoteValue: remoteVal ?? null,
      });
    }
  }

  if (conflicts.length > 0) {
    return { kind: "manual", conflicts, serverVersion };
  }
  if (mergedFields.length === 0) {
    return { kind: "converged", resolvedPayload: remoteRecord };
  }
  return {
    kind: "auto_merged",
    mergedPayload: { ...merged, version: serverVersion },
    serverVersion,
    mergedFields,
  };
}

// ── Smart Queue Dependency Priority & Pre-Flight Security Invariants ─────────

/**
 * Dependency-aware priority tiers for Smart Outbox Queue scheduling.
 * Lower numbers drain first across distinct (entity, entityId) keys while
 * strict per-(entity, entityId) FIFO is always preserved.
 */
export const SYNC_ENTITY_PRIORITY: Readonly<Record<SyncEntity, number>> = {
  school: 10,
  classes: 20,
  grading_scale: 20,
  user: 25,
  student: 30,
  marks: 35,
  attendance: 40,
  fln: 45,
  mtr: 45,
  batch_import: 50,
};

export function getSyncEntityPriority(entity: SyncEntity): number {
  return SYNC_ENTITY_PRIORITY[entity] ?? 50;
}

export function compareOutboxPriority(
  a: Pick<SyncOutboxRecord, "entity" | "createdAt" | "opId">,
  b: Pick<SyncOutboxRecord, "entity" | "createdAt" | "opId">,
): number {
  const priDiff =
    getSyncEntityPriority(a.entity) - getSyncEntityPriority(b.entity);
  if (priDiff !== 0) return priDiff;
  const timeDiff = a.createdAt.localeCompare(b.createdAt);
  if (timeDiff !== 0) return timeDiff;
  return a.opId.localeCompare(b.opId);
}

/** Max serialized byte size for a single outbound sync payload (512 KB). */
export const MAX_OUTBOX_PAYLOAD_BYTES = 512 * 1024;

const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Recursively detects prototype-pollution keys on plain objects/arrays. */
export function hasForbiddenPrototypeKey(
  value: unknown,
  maxDepth = 12,
): boolean {
  if (maxDepth < 0 || value === null || typeof value !== "object") {
    return false;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasForbiddenPrototypeKey(item, maxDepth - 1)) return true;
    }
    return false;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_PROTO_KEYS.has(key)) return true;
    if (
      hasForbiddenPrototypeKey(
        (value as Record<string, unknown>)[key],
        maxDepth - 1,
      )
    ) {
      return true;
    }
  }
  return false;
}

export interface OutboundInvariantFailure {
  readonly code:
    | "INVARIANT_MALFORMED_OP"
    | "INVARIANT_TENANT_MISMATCH"
    | "INVARIANT_PROTOTYPE_POLLUTION"
    | "INVARIANT_PAYLOAD_TOO_LARGE";
  readonly message: string;
}

/**
 * Pre-flight defense-in-depth invariant gate executed before any outbox item
 * leaves the device. Quarantines poison-pill or cross-tenant records locally
 * without tripping the circuit breaker for healthy traffic.
 */
export function validateOutboundPayloadInvariant(
  item: SyncOutboxRecord,
): Result<SyncOutboxRecord, OutboundInvariantFailure> {
  if (!item.opId?.trim() || !item.schoolId?.trim() || !item.entityId?.trim()) {
    return {
      ok: false,
      error: {
        code: "INVARIANT_MALFORMED_OP",
        message:
          "অবৈধ সিঙ্ক অপারেশন শনাক্ত হয়েছে (opId/schoolId/entityId অসম্পূর্ণ)।",
      },
    };
  }

  if (item.payload !== null && item.payload !== undefined) {
    if (hasForbiddenPrototypeKey(item.payload)) {
      return {
        ok: false,
        error: {
          code: "INVARIANT_PROTOTYPE_POLLUTION",
          message: "নিরাপত্তা নীতি লঙ্ঘন: অনিরাপদ পেলোড কী শনাক্ত হয়েছে।",
        },
      };
    }

    if (typeof item.payload === "object" && !Array.isArray(item.payload)) {
      const rec = item.payload as Record<string, unknown>;
      const payloadSchoolId =
        typeof rec.schoolId === "string"
          ? rec.schoolId
          : typeof rec.school_id === "string"
            ? rec.school_id
            : undefined;
      if (payloadSchoolId && payloadSchoolId !== item.schoolId) {
        return {
          ok: false,
          error: {
            code: "INVARIANT_TENANT_MISMATCH",
            message: "মাল্টি-টেন্যান্ট নিরাপত্তা ব্লক: পেলোডের বিদ্যালয় আইডি অমিল।",
          },
        };
      }
    }

    try {
      const serialized = JSON.stringify(item.payload);
      if (serialized && serialized.length > MAX_OUTBOX_PAYLOAD_BYTES) {
        return {
          ok: false,
          error: {
            code: "INVARIANT_PAYLOAD_TOO_LARGE",
            message: "সিঙ্ক পেলোডের আকার সীমা (৫১২ KB) অতিক্রম করেছে।",
          },
        };
      }
    } catch {
      return {
        ok: false,
        error: {
          code: "INVARIANT_MALFORMED_OP",
          message: "সিঙ্ক পেলোড সিরিয়ালাইজ করা সম্ভব হয়নি।",
        },
      };
    }
  }

  return ok(item);
}

// ── Adaptive SRE Retry Budget (Sliding-Window Anti-Storm Fail-Safe) ──────────

export interface RetryBudgetConfig {
  readonly windowMs: number;
  readonly minRetriesPerWindow: number;
  readonly maxRetryRatio: number;
}

export const DEFAULT_RETRY_BUDGET_CONFIG: RetryBudgetConfig = {
  windowMs: 60_000,
  minRetriesPerWindow: 6,
  maxRetryRatio: 0.25,
};

export interface RetryBudgetSnapshot {
  readonly totalRequests: number;
  readonly retryRequests: number;
  readonly allowedRetries: number;
  readonly exhausted: boolean;
}

/**
 * Sliding-window Retry Budget (Google SRE fail-safe pattern).
 * Caps retry amplification to `max(minRetriesPerWindow, floor(total * maxRetryRatio))`
 * inside a rolling time window so outages never trigger retry storms.
 */
export class RetryBudget {
  private readonly cfg: RetryBudgetConfig;
  private requestTimestamps: number[] = [];
  private retryTimestamps: number[] = [];

  constructor(config?: Partial<RetryBudgetConfig>) {
    this.cfg = {
      windowMs: Math.max(
        1_000,
        config?.windowMs ?? DEFAULT_RETRY_BUDGET_CONFIG.windowMs,
      ),
      minRetriesPerWindow: Math.max(
        1,
        Math.floor(
          config?.minRetriesPerWindow ??
            DEFAULT_RETRY_BUDGET_CONFIG.minRetriesPerWindow,
        ),
      ),
      maxRetryRatio: Math.min(
        1,
        Math.max(
          0.05,
          config?.maxRetryRatio ?? DEFAULT_RETRY_BUDGET_CONFIG.maxRetryRatio,
        ),
      ),
    };
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.cfg.windowMs;
    if (this.requestTimestamps.length > 0) {
      this.requestTimestamps = this.requestTimestamps.filter((t) => t > cutoff);
    }
    if (this.retryTimestamps.length > 0) {
      this.retryTimestamps = this.retryTimestamps.filter((t) => t > cutoff);
    }
  }

  recordRequest(nowMs = Date.now()): void {
    this.prune(nowMs);
    this.requestTimestamps.push(nowMs);
  }

  canRetry(nowMs = Date.now()): boolean {
    this.prune(nowMs);
    const allowed = Math.max(
      this.cfg.minRetriesPerWindow,
      Math.floor(this.requestTimestamps.length * this.cfg.maxRetryRatio),
    );
    return this.retryTimestamps.length < allowed;
  }

  tryConsumeRetry(nowMs = Date.now()): boolean {
    if (!this.canRetry(nowMs)) return false;
    this.retryTimestamps.push(nowMs);
    return true;
  }

  getSnapshot(nowMs = Date.now()): RetryBudgetSnapshot {
    this.prune(nowMs);
    const totalRequests = this.requestTimestamps.length;
    const retryRequests = this.retryTimestamps.length;
    const allowedRetries = Math.max(
      this.cfg.minRetriesPerWindow,
      Math.floor(totalRequests * this.cfg.maxRetryRatio),
    );
    return {
      totalRequests,
      retryRequests,
      allowedRetries,
      exhausted: retryRequests >= allowedRetries,
    };
  }

  reset(): void {
    this.requestTimestamps = [];
    this.retryTimestamps = [];
  }
}
