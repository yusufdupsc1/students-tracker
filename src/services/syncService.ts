import {
  compressStudentPhotoDataUrl,
  estimateDataUrlBytes,
  MAX_STUDENT_PHOTO_BYTES,
} from "../lib/studentPhoto";
import { db } from "../db/schema";
import { submitLocalOutboxForAdminReview } from "./pendingReviewService";
import { assertCan, AuthzError, type Actor } from "../auth/policy";
import {
  CircuitBreaker,
  classifySyncError,
  computeReconnectDrainJitterMs,
  computeRetryDelayMs,
  DEFAULT_CIRCUIT_BREAKER_CONFIG,
  DEFAULT_RETRY_POLICY,
  generateUuidV7,
  isRemoteSyncEntity,
  resolveSyncConflictPolicy,
  RetryBudget,
  validateOutboundPayloadInvariant,
  type CircuitBreakerConfig,
  type CircuitBreakerSnapshot,
  type RetryPolicyConfig,
  type SyncConflictRecord,
  type SyncEntity,
  type SyncOutboxRecord,
} from "../domain";
import {
  notifyCrossTabMutation,
  subscribeCrossTabSync,
  withDatabaseLock,
} from "../lib/persistence";
import { reportError } from "../lib/errorReporter";
import { NotFoundError } from "../lib/errors";
import { logger } from "../lib/logger";
import {
  getValidCloudAccessToken,
  hasStoredCloudSession,
  subscribeCloudAuth,
} from "../lib/supabaseAuth";
import {
  outboxRepo,
  subscribeBulkLocalImport,
  subscribeLocalOutboxEnqueued,
  type OutboxCounts,
} from "../repositories/outboxRepo";
import {
  createSupabaseRealtimeClient,
  type RealtimeChangeEvent,
} from "../repositories/supabaseRealtimeClient";
import { runLoggedServiceCall } from "./serviceLogger";
import {
  applyRemoteEntityLocallyInTx,
  recomputeStudentAttendanceBatchInTx,
} from "./syncApplyLocal";
import { createSyncEchoTracker } from "./syncEchoTracker";
import {
  ATTENDANCE_DIFF_FIELDS,
  FLN_DIFF_FIELDS,
  MTR_DIFF_FIELDS,
  recordsMatchFields,
  SCHOOL_DIFF_FIELDS,
  STUDENT_DIFF_FIELDS,
} from "./syncSnapshotHelpers";
import {
  createSupabaseHttpTransport,
  normalizeServerRecord,
  readSupabaseEnvConfig,
  SyncTransportError,
  type SyncTransport,
} from "../repositories/supabaseSyncGateway";

/**
 * Scoped Role-Based Auto-Sync Push Gate:
 * - Approved `admin` and `head_teacher` can auto-sync school-scoped mutations.
 * - Approved `teacher` with at least one assigned class (or `"all"`) can
 *   auto-sync their own class-scoped mutations in real time; PostgreSQL RLS
 *   and `apply_sync_mutation` enforce strict `school_id` + `assigned_class_ids`.
 * - `viewer`, unapproved accounts, and teachers with empty `[]` class scope
 *   remain read-only and cannot push mutations.
 */
export function canActorPushSync(actor: Actor | null | undefined): boolean {
  if (!actor || actor.approved !== true) return false;
  if (actor.role === "admin" || actor.role === "head_teacher") return true;
  if (actor.role === "teacher") {
    return (
      actor.scope.classIds === "all" ||
      (Array.isArray(actor.scope.classIds) && actor.scope.classIds.length > 0)
    );
  }
  return false;
}

/**
 * Administrative Sync Controls Gate:
 * Bulk backfill, selective outbox force-sync, and discarding queued items
 * remain restricted to school admins.
 */
export function isAdminSyncController(
  actor: Actor | null | undefined,
): boolean {
  return Boolean(actor && actor.approved === true && actor.role === "admin");
}

export interface SyncDrainSummary {
  readonly status:
    | "completed"
    | "offline"
    | "circuit_open"
    | "unconfigured"
    | "already_draining"
    | "admin_only_locked";
  readonly recoveredInflight: number;
  readonly attempted: number;
  readonly synced: number;
  readonly retried: number;
  readonly deadLettered: number;
  readonly conflictsQueued: number;
  readonly autoMerged: number;
  readonly circuit: CircuitBreakerSnapshot;
}

export interface SyncBackfillResult {
  readonly queuedSchool: number;
  readonly queuedStudents: number;
  readonly queuedDependent: number;
  readonly clearedDead: number;
  readonly clearedConflicts: number;
  readonly synced: number;
  readonly skippedUnchanged?: number;
  readonly alreadyUpToDate?: boolean;
}

export interface SyncRuntimeState {
  readonly online: boolean;
  readonly draining: boolean;
  readonly configured: boolean;
  readonly envConfigured?: boolean;
  readonly realtimeConnected?: boolean;
  readonly circuit: CircuitBreakerSnapshot;
  readonly lastSyncAttemptAt: string | null;
  readonly lastSyncError: string | null;
}

export interface SyncCoordinatorDeps {
  readonly transport?: SyncTransport | null;
  readonly getAccessToken?: () =>
    Promise<string | undefined> | string | undefined;
  readonly hasAccessToken?: () => boolean;
  readonly concurrencyCap?: number;
  readonly timeoutMs?: number;
  readonly retryPolicy?: Partial<RetryPolicyConfig>;
  readonly circuitBreakerConfig?: Partial<CircuitBreakerConfig>;
  readonly nowMs?: () => number;
  readonly random?: () => number;
  readonly isOnline?: () => boolean;
  readonly maxBatchesPerDrain?: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_CONCURRENCY_CAP = 12;
const DEFAULT_BATCH_RPC_SIZE = 25;
const DEFAULT_MAX_BATCHES_PER_DRAIN = 250;
const REALTIME_PULL_COOLDOWN_MS = 60_000;
const POLLING_PULL_COOLDOWN_MS = 15_000;
const DELTA_CURSOR_OVERLAP_MS = 2_000;
const PARKED_ROLL_THRESHOLD = 100_000;
const TEMP_PARK_ROLL_START = 900_000;

function resolveAdaptiveConcurrencyCap(explicitCap?: number): number {
  if (explicitCap !== undefined) {
    return Math.max(1, Math.floor(explicitCap));
  }
  if (typeof navigator !== "undefined") {
    const conn = (
      navigator as unknown as {
        connection?: { effectiveType?: string; saveData?: boolean };
      }
    ).connection;
    if (
      conn?.saveData ||
      conn?.effectiveType === "slow-2g" ||
      conn?.effectiveType === "2g"
    ) {
      return 3;
    }
    if (conn?.effectiveType === "3g") {
      return 6;
    }
  }
  return DEFAULT_CONCURRENCY_CAP;
}

function allocateFreeRoll(usedRolls: Set<number>, start: number): number {
  let candidate = start;
  while (usedRolls.has(candidate)) {
    candidate += 1;
  }
  usedRolls.add(candidate);
  return candidate;
}

export function createSyncCoordinator(deps: SyncCoordinatorDeps = {}) {
  const retryPolicy: RetryPolicyConfig = {
    ...DEFAULT_RETRY_POLICY,
    ...deps.retryPolicy,
  };
  const cbConfig: CircuitBreakerConfig = {
    ...DEFAULT_CIRCUIT_BREAKER_CONFIG,
    ...deps.circuitBreakerConfig,
  };
  const circuitBreaker = new CircuitBreaker(cbConfig);
  const retryBudget = new RetryBudget();
  const getConcurrencyCap = () =>
    resolveAdaptiveConcurrencyCap(deps.concurrencyCap);
  const timeoutMs = Math.max(
    50,
    Math.floor(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  );
  const maxBatches = Math.max(
    1,
    Math.floor(deps.maxBatchesPerDrain ?? DEFAULT_MAX_BATCHES_PER_DRAIN),
  );
  const nowMs = deps.nowMs ?? (() => Date.now());
  const random = deps.random ?? (() => Math.random());
  const isOnline =
    deps.isOnline ??
    (() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  let draining = false;
  let pulling = false;
  let realtimeConnected = false;
  let broadcastFn: ((event: RealtimeChangeEvent) => void) | null = null;
  let recoveredOnce = false;
  let lastSyncAttemptAt: string | null = null;
  let lastSyncError: string | null = null;
  const listeners = new Set<() => void>();
  const echoTracker = createSyncEchoTracker(nowMs);
  const recordSelfPush = echoTracker.recordSelfPush;
  const isRecentSelfEcho = echoTracker.isRecentSelfEcho;

  function notify() {
    for (const cb of listeners) {
      try {
        cb();
      } catch (err) {
        reportError(err, "syncCoordinator.subscriber");
      }
    }
  }

  function resolveTransport(): SyncTransport | null {
    if (deps.transport !== undefined) {
      return deps.transport;
    }
    const env = readSupabaseEnvConfig();
    if (!env) return null;
    // Fail closed when no authenticated Supabase JWT provider or active cloud session is available:
    // sending the public anon key causes auth.uid() to be null (42501).
    if (!deps.getAccessToken) return null;
    if (deps.hasAccessToken && !deps.hasAccessToken()) return null;
    return createSupabaseHttpTransport({
      baseUrl: env.baseUrl,
      anonKey: env.anonKey,
      getAccessToken: deps.getAccessToken,
      requireAccessToken: true,
      defaultTimeoutMs: timeoutMs,
    });
  }

  async function runBounded<T>(
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const result = await fn(controller.signal);
      if (timedOut) {
        throw new SyncTransportError(
          `Operation timed out after ${timeoutMs}ms`,
          {
            isTimeout: true,
            code: "TIMEOUT",
          },
        );
      }
      return result;
    } catch (err) {
      if (timedOut) {
        throw new SyncTransportError(
          `Operation timed out after ${timeoutMs}ms`,
          {
            isTimeout: true,
            code: "TIMEOUT",
          },
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function handleConflict(params: {
    actor: Actor;
    item: SyncOutboxRecord;
    transport: SyncTransport;
    err: unknown;
  }): Promise<"synced" | "auto_merged" | "manual"> {
    const { actor, item, transport, err } = params;
    const tErr = err as {
      serverRecord?: Record<string, unknown>;
      serverVersion?: number;
      sqlState?: string;
      code?: string;
      message?: string;
    };

    // Self-heal Postgres 23505 unique-constraint collision on (school_id, class_id, roll)
    // when a graduated/deleted or newly promoted student still occupies the target slot on Supabase.
    const isStudentRollUniqueCollision =
      (item.entity === "student" || item.entity === "marks") &&
      item.operation === "upsert" &&
      (tErr?.sqlState === "23505" ||
        tErr?.code === "23505" ||
        /students_school_id_class_id_roll_key/i.test(tErr?.message ?? ""));

    if (isStudentRollUniqueCollision && transport.pullSchoolSnapshot) {
      const targetClassId = Number(item.payload.classId ?? item.classId);
      const targetRoll = Number(item.payload.roll);
      if (Number.isFinite(targetClassId) && Number.isFinite(targetRoll)) {
        try {
          const snapshot = await runBounded((signal) =>
            transport.pullSchoolSnapshot!(item.schoolId, { signal }),
          );
          const occupantRaw = snapshot.students.find((row) => {
            const norm = normalizeServerRecord(row) ?? row;
            const id = typeof norm.id === "string" ? norm.id : "";
            return (
              id !== "" &&
              id !== item.entityId &&
              Number(norm.classId) === targetClassId &&
              Number(norm.roll) === targetRoll
            );
          });
          if (occupantRaw) {
            const occupant = normalizeServerRecord(occupantRaw) ?? occupantRaw;
            const occupantId = String(occupant.id);
            const localOccupant = await db.students.get(occupantId);
            const tsNow = nowMs();
            const isoNow = new Date(tsNow).toISOString();
            const usedRollsInTargetClass = new Set<number>();
            for (const r of snapshot.students) {
              const nr = normalizeServerRecord(r) ?? r;
              if (Number(nr.classId) === targetClassId) {
                const rr = Number(nr.roll);
                if (Number.isFinite(rr)) usedRollsInTargetClass.add(rr);
              }
            }

            if (!localOccupant || Boolean(occupant.deletedAt)) {
              // Stale / graduated / already soft-deleted remote student still occupies
              // UNIQUE(school_id, class_id, roll). Move it to a free archive roll first,
              // then soft-delete it so the slot is guaranteed vacant on Postgres.
              const archiveRoll = allocateFreeRoll(
                usedRollsInTargetClass,
                PARKED_ROLL_THRESHOLD + 1,
              );
              const parkOp: SyncOutboxRecord = {
                opId: generateUuidV7(tsNow),
                schoolId: item.schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: occupantId,
                classId: targetClassId,
                operation: "upsert",
                payload: {
                  ...occupant,
                  id: occupantId,
                  classId: targetClassId,
                  roll: archiveRoll,
                },
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: isoNow,
                updatedAt: isoNow,
              };
              await runBounded((signal) => transport.push(parkOp, { signal }));
              const deleteOp: SyncOutboxRecord = {
                opId: generateUuidV7(tsNow + 1),
                schoolId: item.schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: occupantId,
                classId: targetClassId,
                operation: "delete",
                payload: { id: occupantId },
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: isoNow,
                updatedAt: isoNow,
              };
              await runBounded((signal) =>
                transport.push(deleteOp, { signal }),
              );
              await outboxRepo.updatePayloadAndRequeue({
                scope: actor.scope,
                opId: item.opId,
                nextOpId: generateUuidV7(nowMs() + 2),
                payload: { ...item.payload },
                baseVersion: undefined,
                status: "pending",
                nowMs: nowMs(),
              });
              circuitBreaker.recordSuccess();
              return "auto_merged";
            }

            // Active local occupant: check whether its final local slot is free on remote.
            const occupantTargetTaken = snapshot.students.some((r) => {
              const nr = normalizeServerRecord(r) ?? r;
              const nid = typeof nr.id === "string" ? nr.id : "";
              return (
                nid !== "" &&
                nid !== occupantId &&
                Number(nr.classId) === localOccupant.classId &&
                Number(nr.roll) === localOccupant.roll
              );
            });
            const canMoveDirectly =
              (localOccupant.classId !== targetClassId ||
                localOccupant.roll !== targetRoll) &&
              !occupantTargetTaken;

            if (canMoveDirectly) {
              const moveOp: SyncOutboxRecord = {
                opId: generateUuidV7(tsNow),
                schoolId: item.schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: localOccupant.id,
                classId: localOccupant.classId,
                operation: "upsert",
                payload: { ...localOccupant } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: isoNow,
                updatedAt: isoNow,
              };
              await runBounded((signal) => transport.push(moveOp, { signal }));
            } else {
              // Roll swap / promotion chain: temporarily park occupant at a free high roll,
              // then queue occupant's final upsert after item lands.
              const tempRoll = allocateFreeRoll(
                usedRollsInTargetClass,
                TEMP_PARK_ROLL_START + 1,
              );
              const parkOp: SyncOutboxRecord = {
                opId: generateUuidV7(tsNow),
                schoolId: item.schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: localOccupant.id,
                classId: targetClassId,
                operation: "upsert",
                payload: {
                  ...localOccupant,
                  classId: targetClassId,
                  roll: tempRoll,
                } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: isoNow,
                updatedAt: isoNow,
              };
              const parkRes = await runBounded((signal) =>
                transport.push(parkOp, { signal }),
              );
              const followUpTs = nowMs() + 3;
              const followUpIso = new Date(followUpTs).toISOString();
              await db.transaction("rw", [db.syncOutbox], async () => {
                const existingOccupantOps = await db.syncOutbox
                  .where("schoolId")
                  .equals(item.schoolId)
                  .filter(
                    (o) =>
                      o.entityId === localOccupant.id &&
                      (o.entity === "student" || o.entity === "marks") &&
                      (o.status === "pending" || o.status === "failed"),
                  )
                  .toArray();
                if (existingOccupantOps.length > 0) {
                  for (const op of existingOccupantOps) {
                    await db.syncOutbox.put({
                      ...op,
                      baseVersion: parkRes?.serverVersion,
                      status: "pending",
                      attempts: 0,
                      nextAttemptAt: 0,
                      updatedAt: followUpIso,
                    });
                  }
                } else {
                  await db.syncOutbox.put({
                    opId: generateUuidV7(followUpTs),
                    schoolId: item.schoolId,
                    actorId: actor.userId,
                    entity: "student",
                    entityId: localOccupant.id,
                    classId: localOccupant.classId,
                    operation: "upsert",
                    baseVersion: parkRes?.serverVersion,
                    payload: { ...localOccupant } as Record<string, unknown>,
                    status: "pending",
                    attempts: 0,
                    nextAttemptAt: 0,
                    createdAt: followUpIso,
                    updatedAt: followUpIso,
                  });
                }
              });
            }

            await outboxRepo.updatePayloadAndRequeue({
              scope: actor.scope,
              opId: item.opId,
              nextOpId: generateUuidV7(nowMs() + 2),
              payload: { ...item.payload },
              baseVersion: undefined,
              status: "pending",
              nowMs: nowMs(),
            });
            circuitBreaker.recordSuccess();
            return "auto_merged";
          }
        } catch {
          // Fall through to standard conflict resolution if auto-heal cannot resolve directly
        }
      }
    }

    let remoteRecord = normalizeServerRecord(tErr?.serverRecord);
    let serverVersion = tErr?.serverVersion;

    if (!remoteRecord) {
      const fetched = await runBounded((signal) =>
        transport.fetchEntity(item.schoolId, item.entity, item.entityId, {
          signal,
        }),
      );
      if (fetched.found && fetched.record) {
        remoteRecord = normalizeServerRecord(fetched.record) ?? fetched.record;
        serverVersion = fetched.serverVersion;
      }
    }

    if (!remoteRecord) {
      await outboxRepo.recordConflicts({
        scope: actor.scope,
        item,
        conflicts: [
          {
            fieldPath: item.entity,
            fieldLabelBn: "সংস্করণ অমিল",
            localValue: JSON.stringify(item.payload),
            remoteValue: "সার্ভারে রেকর্ড পাওয়া যায়নি বা পরিবর্তিত হয়েছে",
          },
        ],
        remoteRecord: {},
        serverVersion,
        entityNameBn: String(item.payload.name ?? item.entityId),
        nowMs: nowMs(),
      });
      return "manual";
    }

    const remoteTimestamp =
      typeof remoteRecord.updatedAt === "string"
        ? remoteRecord.updatedAt
        : typeof remoteRecord.updated_at === "string"
          ? remoteRecord.updated_at
          : undefined;

    // Never flag our own synthetic temporary parked roll (>= 100,000, e.g. 900001)
    // as a manual user conflict: normalize remote roll to the real local roll so
    // non-roll conflicts still run through ADR-003 while parked rolls self-heal cleanly.
    const remoteRollNum = Number(remoteRecord.roll);
    const localRollNum = Number(item.payload.roll);
    const isSyntheticRemoteParkedRoll =
      (item.entity === "student" || item.entity === "marks") &&
      item.operation === "upsert" &&
      Number.isFinite(remoteRollNum) &&
      remoteRollNum >= PARKED_ROLL_THRESHOLD &&
      Number.isFinite(localRollNum) &&
      localRollNum > 0 &&
      localRollNum < PARKED_ROLL_THRESHOLD;

    if (isSyntheticRemoteParkedRoll) {
      const mergedFromPark: Record<string, unknown> = {
        ...remoteRecord,
        ...item.payload,
        roll: localRollNum,
      };
      await outboxRepo.updatePayloadAndRequeue({
        scope: actor.scope,
        opId: item.opId,
        nextOpId: generateUuidV7(nowMs()),
        payload: mergedFromPark,
        baseVersion: serverVersion,
        status: "pending",
        nowMs: nowMs(),
      });
      circuitBreaker.recordSuccess();
      return "auto_merged";
    }

    const decision = resolveSyncConflictPolicy({
      entity: item.entity,
      operation: item.operation,
      localPayload: item.payload,
      baseSnapshot: item.baseSnapshot,
      remoteRecord,
      localTimestamp: item.updatedAt,
      remoteTimestamp,
      serverVersion,
      actorRole: actor.role,
    });

    if (decision.kind === "converged") {
      await outboxRepo.markSynced(actor.scope, item.opId, nowMs());
      const prevCb = circuitBreaker.getSnapshot(nowMs()).state;
      circuitBreaker.recordSuccess();
      const nextCb = circuitBreaker.getSnapshot(nowMs()).state;
      if (nextCb !== prevCb) {
        logger.info("sync.circuit.transition", {
          schoolId: actor.scope.schoolId,
          fromStatus: prevCb,
          toStatus: nextCb,
        });
      }
      return "synced";
    }

    if (decision.kind === "lww_remote") {
      await db.transaction(
        "rw",
        [
          db.students,
          db.attendance,
          db.flnPhases,
          db.mtrRecords,
          db.school,
          db.syncOutbox,
          db.meta,
        ],
        async () => {
          await applyRemoteEntityLocallyInTx({
            schoolId: actor.scope.schoolId,
            entity: item.entity,
            entityId: item.entityId,
            remoteRecord: decision.remoteRecord,
            nowIso: new Date(nowMs()).toISOString(),
          });
        },
      );
      await outboxRepo.markSynced(actor.scope, item.opId, nowMs());
      circuitBreaker.recordSuccess();
      return "synced";
    }

    if (decision.kind === "auto_merged" || decision.kind === "lww_local") {
      const nextPayload =
        decision.kind === "auto_merged"
          ? decision.mergedPayload
          : decision.resolvedPayload;
      await outboxRepo.updatePayloadAndRequeue({
        scope: actor.scope,
        opId: item.opId,
        nextOpId: generateUuidV7(nowMs()),
        payload: nextPayload,
        baseVersion: decision.serverVersion,
        status: "pending",
        nowMs: nowMs(),
      });
      circuitBreaker.recordSuccess();
      return "auto_merged";
    }

    // Manual conflict queue -> NEVER silently drop local edit
    await outboxRepo.recordConflicts({
      scope: actor.scope,
      item,
      conflicts: [...decision.conflicts],
      remoteRecord,
      serverVersion: decision.serverVersion,
      entityNameBn: String(
        item.payload.name ?? remoteRecord.name ?? item.entityId,
      ),
      remoteTimestamp,
      nowMs: nowMs(),
    });
    return "manual";
  }

  interface WaveSuccessRecord {
    readonly item: SyncOutboxRecord;
    readonly pushRes?: {
      readonly serverVersion?: number | undefined;
      readonly serverRecord?: Record<string, unknown> | undefined;
    };
  }

  async function autoHealParkedRollConflicts(actor: Actor): Promise<number> {
    const schoolId = actor.scope.schoolId;
    const tsNow = nowMs();
    const isoNow = new Date(tsNow).toISOString();
    let healed = 0;

    try {
      const unresolved = await db.syncConflicts
        .where("schoolId")
        .equals(schoolId)
        .filter((c) => !c.resolvedAt)
        .toArray();

      const parkedConflicts = unresolved.filter(
        (c) =>
          (c.entity === "student" || c.entity === "marks") &&
          c.fieldPath === "roll" &&
          Number(c.remoteValue) >= PARKED_ROLL_THRESHOLD,
      );

      if (parkedConflicts.length > 0) {
        const healedEntityIds = new Set<string>();
        await db.transaction(
          "rw",
          [db.syncConflicts, db.syncOutbox, db.students],
          async () => {
            for (const conflict of parkedConflicts) {
              await db.syncConflicts.put({
                ...conflict,
                status: "resolved_local",
                resolvedAt: isoNow,
              });
              healedEntityIds.add(conflict.entityId);
              healed += 1;
            }

            // Revive any dead-lettered student ops tied to those healed conflicts
            const deadOps = await db.syncOutbox
              .where("[schoolId+status]")
              .equals([schoolId, "dead"])
              .toArray();
            const revivedEntityIds = new Set<string>();
            for (const op of deadOps) {
              if (
                healedEntityIds.has(op.entityId) ||
                ((op.entity === "student" || op.entity === "marks") &&
                  /ডাটা দ্বন্দ্ব \(রোল\)|VERSION_CONFLICT/i.test(
                    op.lastError ?? "",
                  ))
              ) {
                const localStudent = await db.students.get(op.entityId);
                const payload = localStudent
                  ? ({ ...localStudent } as Record<string, unknown>)
                  : op.payload;
                await db.syncOutbox.put({
                  ...op,
                  payload,
                  baseVersion: undefined,
                  status: "pending",
                  attempts: 0,
                  nextAttemptAt: 0,
                  lastError: undefined,
                  lastErrorCode: undefined,
                  updatedAt: isoNow,
                });
                revivedEntityIds.add(op.entityId);
                healed += 1;
              }
            }

            // Ensure every healed conflict entity has a fresh pending upsert
            for (const entityId of healedEntityIds) {
              if (revivedEntityIds.has(entityId)) continue;
              const localStudent = await db.students.get(entityId);
              if (!localStudent || localStudent.roll >= PARKED_ROLL_THRESHOLD) {
                continue;
              }
              await db.syncOutbox.put({
                opId: generateUuidV7(tsNow + healed),
                schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: localStudent.id,
                classId: localStudent.classId,
                operation: "upsert",
                payload: { ...localStudent } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: isoNow,
                updatedAt: isoNow,
              });
            }
          },
        );
      }
    } catch (err) {
      reportError(err, "syncService.autoHealParkedRollConflicts");
    }
    return healed;
  }

  type SinglePushOutcome =
    "synced" | "retried" | "dead" | "conflict_manual" | "auto_merged";

  function recordSinglePushSuccess(
    item: SyncOutboxRecord,
    pushRes: Awaited<ReturnType<SyncTransport["push"]>> | undefined,
    waveSuccesses: WaveSuccessRecord[],
  ): SinglePushOutcome {
    waveSuccesses.push(pushRes ? { item, pushRes } : { item });
    recordSelfPush(item.entity, item.entityId, pushRes?.serverVersion);
    if (broadcastFn) {
      const entityToTable: Partial<
        Record<SyncEntity, RealtimeChangeEvent["table"]>
      > = {
        school: "schools",
        student: "students",
        marks: "students",
        attendance: "attendance",
        fln: "fln_phases",
        mtr: "mtr_records",
      };
      const table = entityToTable[item.entity];
      if (table) {
        const normalizedRec = pushRes?.serverRecord
          ? normalizeServerRecord(pushRes.serverRecord)
          : undefined;
        const recordPayload: Record<string, unknown> = {
          ...item.payload,
          ...(normalizedRec ?? {}),
          id:
            typeof normalizedRec?.id === "string" && normalizedRec.id
              ? normalizedRec.id
              : item.entityId,
          schoolId: item.schoolId,
          ...(typeof pushRes?.serverVersion === "number"
            ? { version: pushRes.serverVersion }
            : {}),
        };
        broadcastFn({
          table,
          eventType: item.operation === "delete" ? "DELETE" : "UPDATE",
          record: item.operation === "delete" ? undefined : recordPayload,
          oldRecord: item.operation === "delete" ? recordPayload : undefined,
        });
      }
    }
    circuitBreaker.recordSuccess();
    lastSyncError = null;
    return "synced";
  }

  async function handleSinglePushError(
    actor: Actor,
    item: SyncOutboxRecord,
    transport: SyncTransport,
    err: unknown,
  ): Promise<SinglePushOutcome> {
    const errObj = err as {
      status?: number;
      code?: string;
      sqlState?: string;
      message?: string;
      name?: string;
      retryAfterHeader?: string | null;
      isTimeout?: boolean;
      isNetworkError?: boolean;
    };
    const cls = classifySyncError(
      {
        status: errObj?.status,
        code: errObj?.code,
        sqlState: errObj?.sqlState,
        message: errObj?.message,
        name: errObj?.name,
        retryAfterHeader: errObj?.retryAfterHeader,
        isTimeout: errObj?.isTimeout,
        isNetworkError: errObj?.isNetworkError,
      },
      nowMs(),
    );

    lastSyncError = cls.message;

    if (cls.category === "conflict") {
      const res = await handleConflict({ actor, item, transport, err });
      if (res === "synced") return "synced";
      if (res === "auto_merged") return "auto_merged";
      return "conflict_manual";
    }

    if (cls.category === "permanent") {
      await outboxRepo.markDead({
        scope: actor.scope,
        opId: item.opId,
        attempts: item.attempts + 1,
        lastError: cls.message,
        lastErrorCode: cls.code,
        nowMs: nowMs(),
      });
      return "dead";
    }

    // Transient -> circuit breaker + bounded exponential backoff with FULL jitter + Retry-After
    const nextAttempts = item.attempts + 1;
    const prevCbState = circuitBreaker.getSnapshot(nowMs()).state;
    circuitBreaker.recordFailure(nowMs());
    const nextCbState = circuitBreaker.getSnapshot(nowMs()).state;
    if (nextCbState !== prevCbState) {
      logger.warn("sync.circuit.transition", {
        schoolId: actor.scope.schoolId,
        fromStatus: prevCbState,
        toStatus: nextCbState,
        errorCode: cls.code,
      });
    }

    if (nextAttempts >= retryPolicy.maxAttempts) {
      await outboxRepo.markDead({
        scope: actor.scope,
        opId: item.opId,
        attempts: nextAttempts,
        lastError: `${cls.message} (সর্বোচ্চ ${retryPolicy.maxAttempts} বার চেষ্টার পর ব্যর্থ)`,
        lastErrorCode: "MAX_ATTEMPTS_EXCEEDED",
        nowMs: nowMs(),
      });
      return "dead";
    }

    const budgetAllowsRetry = retryBudget.tryConsumeRetry(nowMs());
    const baseDelayMs = computeRetryDelayMs({
      attempts: item.attempts,
      retryAfterMs: cls.retryAfterMs,
      config: retryPolicy,
      random,
    });
    // Fail-safe retry budget: when retry storm cap is reached, apply double backoff
    // (minimum 15s) to shed load gracefully instead of hammering the backend.
    const delayMs = budgetAllowsRetry
      ? baseDelayMs
      : Math.min(retryPolicy.maxDelayMs, Math.max(15_000, baseDelayMs * 2));
    await outboxRepo.markFailedRetry({
      scope: actor.scope,
      opId: item.opId,
      attempts: nextAttempts,
      nextAttemptAt: nowMs() + delayMs,
      lastError: cls.message,
      lastErrorCode: cls.code,
      nowMs: nowMs(),
    });
    return "retried";
  }

  async function ensureCompressedPhotoPayload(
    item: SyncOutboxRecord,
  ): Promise<SyncOutboxRecord> {
    if (item.entity !== "student") return item;
    const payload = item.payload;
    if (!payload || typeof payload !== "object") return item;
    const rec = payload as Record<string, unknown>;
    const rawPhoto = rec.photoUrl;
    if (
      typeof rawPhoto !== "string" ||
      rawPhoto.length === 0 ||
      estimateDataUrlBytes(rawPhoto) <= MAX_STUDENT_PHOTO_BYTES
    ) {
      return item;
    }
    const shrunk = await compressStudentPhotoDataUrl(rawPhoto);
    if (shrunk === rawPhoto) return item;
    return {
      ...item,
      payload: { ...rec, photoUrl: shrunk ?? "" },
    };
  }

  async function quarantinePoisonPill(
    actor: Actor,
    item: SyncOutboxRecord,
    code: string,
    message: string,
  ): Promise<SinglePushOutcome> {
    logger.warn("sync.invariant.quarantine", {
      opId: item.opId,
      schoolId: actor.scope.schoolId,
      entity: item.entity,
      entityId: item.entityId,
      errorCode: code,
    });
    await outboxRepo.markDead({
      scope: actor.scope,
      opId: item.opId,
      attempts: item.attempts + 1,
      lastError: message,
      lastErrorCode: code,
      nowMs: nowMs(),
    });
    return "dead";
  }

  async function processSingleItem(
    actor: Actor,
    item: SyncOutboxRecord,
    transport: SyncTransport,
    waveSuccesses: WaveSuccessRecord[],
  ): Promise<SinglePushOutcome> {
    if (!isRemoteSyncEntity(item.entity)) {
      waveSuccesses.push({ item });
      return "synced";
    }
    try {
      const safeItem = await ensureCompressedPhotoPayload(item);
      const inv = validateOutboundPayloadInvariant(safeItem);
      if (!inv.ok) {
        return quarantinePoisonPill(
          actor,
          item,
          inv.error.code,
          inv.error.message,
        );
      }
      retryBudget.recordRequest(nowMs());
      const pushRes = await runBounded((signal) =>
        transport.push(safeItem, { signal }),
      );
      return recordSinglePushSuccess(item, pushRes, waveSuccesses);
    } catch (err) {
      return handleSinglePushError(actor, item, transport, err);
    }
  }

  async function processWaveBatch(
    actor: Actor,
    batch: readonly SyncOutboxRecord[],
    transport: SyncTransport,
    waveSuccesses: WaveSuccessRecord[],
  ): Promise<SinglePushOutcome[]> {
    const remoteItems = batch.filter((item) => isRemoteSyncEntity(item.entity));
    if (!transport.pushBatch || remoteItems.length < 2) {
      return Promise.all(
        batch.map((item) =>
          processSingleItem(actor, item, transport, waveSuccesses),
        ),
      );
    }
    try {
      const preparedItems = await Promise.all(
        remoteItems.map((it) => ensureCompressedPhotoPayload(it)),
      );
      const quarantinedIds = new Set<string>();
      const validRemoteItems: SyncOutboxRecord[] = [];
      for (const candidate of preparedItems) {
        const inv = validateOutboundPayloadInvariant(candidate);
        if (!inv.ok) {
          quarantinedIds.add(candidate.opId);
          await quarantinePoisonPill(
            actor,
            candidate,
            inv.error.code,
            inv.error.message,
          );
        } else {
          validRemoteItems.push(candidate);
        }
      }
      if (validRemoteItems.length === 0) {
        return batch.map((item) => {
          if (!isRemoteSyncEntity(item.entity)) {
            waveSuccesses.push({ item });
            return "synced";
          }
          return "dead";
        });
      }
      for (let i = 0; i < validRemoteItems.length; i += 1) {
        retryBudget.recordRequest(nowMs());
      }
      const batchResults = await runBounded((signal) =>
        transport.pushBatch!(validRemoteItems, { signal }),
      );
      const resultByOpId = new Map(batchResults.map((r) => [r.opId, r]));
      const outcomes: SinglePushOutcome[] = [];
      for (const item of batch) {
        if (!isRemoteSyncEntity(item.entity)) {
          waveSuccesses.push({ item });
          outcomes.push("synced");
          continue;
        }
        if (quarantinedIds.has(item.opId)) {
          outcomes.push("dead");
          continue;
        }
        const entry = resultByOpId.get(item.opId);
        if (entry?.ok) {
          outcomes.push(
            recordSinglePushSuccess(item, entry.result, waveSuccesses),
          );
        } else {
          outcomes.push(
            await handleSinglePushError(
              actor,
              item,
              transport,
              entry?.error ??
                new SyncTransportError("Missing batch sync result for op", {
                  status: 500,
                  code: "BATCH_ITEM_MISSING",
                }),
            ),
          );
        }
      }
      return outcomes;
    } catch (err) {
      const errCode = (err as { code?: string } | undefined)?.code;
      if (errCode === "BATCH_RPC_UNAVAILABLE") {
        // Gracefully fall back to parallel single-item HTTP/2 pushes before SQL migration is pushed
        return Promise.all(
          batch.map((item) =>
            processSingleItem(actor, item, transport, waveSuccesses),
          ),
        );
      }
      // Network/timeout/5xx on the whole batch request -> route each remote item through standard backoff
      return Promise.all(
        batch.map((item) =>
          isRemoteSyncEntity(item.entity)
            ? handleSinglePushError(actor, item, transport, err)
            : Promise.resolve(
                (() => {
                  waveSuccesses.push({ item });
                  return "synced" as const;
                })(),
              ),
        ),
      );
    }
  }

  async function recoverInterrupted(actor: Actor): Promise<number> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.recoverInterrupted",
      fn: async (logMeta) => {
        assertCan(actor, "read", {
          type: "student",
          schoolId: actor.scope.schoolId,
        });
        const count = await outboxRepo.recoverInflight(actor.scope);
        recoveredOnce = true;
        if (count > 0) notify();
        logMeta.count = count;
        return count;
      },
    });
  }

  async function drainOnce(
    actor: Actor,
    opts?: {
      ignoreBackoff?: boolean;
      forceProbe?: boolean;
      onlyOpIds?: readonly string[];
      onlyAuthorId?: string;
      replayDead?: boolean;
    },
  ): Promise<SyncDrainSummary> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.drainOnce",
      fn: async (logMeta) => {
        assertCan(actor, "read", {
          type: "student",
          schoolId: actor.scope.schoolId,
        });

        const emptySummary = (
          status: SyncDrainSummary["status"],
          recovered = 0,
        ): SyncDrainSummary => ({
          status,
          recoveredInflight: recovered,
          attempted: 0,
          synced: 0,
          retried: 0,
          deadLettered: 0,
          conflictsQueued: 0,
          autoMerged: 0,
          circuit: circuitBreaker.getSnapshot(nowMs()),
        });

        if (!canActorPushSync(actor)) {
          if (
            (actor.role === "head_teacher" || actor.role === "teacher") &&
            isOnline()
          ) {
            try {
              const staged = await submitLocalOutboxForAdminReview(actor);
              if (staged.submitted > 0) {
                logMeta.status = "completed";
                return {
                  ...emptySummary("completed"),
                  attempted: staged.submitted,
                  synced: staged.submitted,
                };
              }
            } catch {
              // Keep local outbox intact if staging upload fails offline/auth
            }
          }
          logMeta.status = "admin_only_locked";
          return emptySummary("admin_only_locked");
        }

        if (draining) {
          logMeta.status = "already_draining";
          return emptySummary("already_draining");
        }

        const transport = resolveTransport();
        if (!transport) {
          logMeta.status = "unconfigured";
          return emptySummary("unconfigured");
        }

        draining = true;
        logger.debug("sync.transition", {
          actorId: actor.userId,
          schoolId: actor.scope.schoolId,
          fromStatus: "idle",
          toStatus: "draining",
        });
        notify();

        try {
          return await withDatabaseLock("bejkhonda-sync-worker", async () => {
            let recovered = 0;
            if (!recoveredOnce) {
              recovered = await outboxRepo.recoverInflight(actor.scope);
              recoveredOnce = true;
            }

            if (!isOnline()) {
              logger.info("sync.transition", {
                actorId: actor.userId,
                schoolId: actor.scope.schoolId,
                fromStatus: "draining",
                toStatus: "offline",
              });
              logMeta.status = "offline";
              return emptySummary("offline", recovered);
            }

            if (opts?.ignoreBackoff) {
              await outboxRepo.resetFailedToDue(actor.scope, nowMs());
            }
            if (
              opts?.forceProbe &&
              circuitBreaker.getSnapshot(nowMs()).state === "open"
            ) {
              circuitBreaker.reset();
              logger.info("sync.circuit.transition", {
                actorId: actor.userId,
                schoolId: actor.scope.schoolId,
                fromStatus: "open",
                toStatus: "closed",
                operation: "forceProbe",
              });
            }

            // Self-heal any historical synthetic parked-roll (>= 100,000) conflicts/dead-letters
            await autoHealParkedRollConflicts(actor);
            if (opts?.replayDead) {
              const allRows = await outboxRepo.list(actor.scope);
              const deadRows = allRows.filter((row) => row.status === "dead");
              for (const dead of deadRows) {
                await outboxRepo
                  .replayDeadItem(actor.scope, dead.opId)
                  .catch(() => undefined);
              }
            }
            // Local-first outbox compaction: skip when syncing explicitly selected opIds
            // so admin-selected opIds are preserved verbatim.
            if (!opts?.onlyOpIds && !opts?.onlyAuthorId) {
              await outboxRepo.compactPendingOutbox(actor.scope);
            }
            const claimFilter =
              opts?.onlyOpIds || opts?.onlyAuthorId
                ? {
                    ...(opts.onlyOpIds
                      ? { onlyOpIds: new Set(opts.onlyOpIds) }
                      : {}),
                    ...(opts.onlyAuthorId
                      ? { onlyAuthorId: opts.onlyAuthorId }
                      : {}),
                  }
                : undefined;

            let attempted = 0;
            let synced = 0;
            let retried = 0;
            let deadLettered = 0;
            let conflictsQueued = 0;
            let autoMerged = 0;
            let stoppedByCircuit = false;
            const deferredOpIds = new Set<string>();

            for (let iter = 0; iter < maxBatches; iter++) {
              const ts = nowMs();
              const prevGateState = circuitBreaker.getSnapshot(ts).state;
              if (!circuitBreaker.canAttempt(ts)) {
                stoppedByCircuit = true;
                break;
              }
              const afterGateState = circuitBreaker.getSnapshot(ts).state;
              if (afterGateState !== prevGateState) {
                logger.info("sync.circuit.transition", {
                  actorId: actor.userId,
                  schoolId: actor.scope.schoolId,
                  fromStatus: prevGateState,
                  toStatus: afterGateState,
                });
              }

              const isHalfOpen = afterGateState === "half_open";
              const claimCap = isHalfOpen
                ? 1
                : deps.concurrencyCap !== undefined
                  ? getConcurrencyCap()
                  : transport.pushBatch
                    ? DEFAULT_BATCH_RPC_SIZE
                    : getConcurrencyCap();
              const batch = await outboxRepo.claimNextPerEntityBatch(
                actor.scope,
                ts,
                claimCap,
                deferredOpIds,
                claimFilter,
              );
              if (batch.length === 0) break;

              lastSyncAttemptAt = new Date(ts).toISOString();
              const waveSuccesses: WaveSuccessRecord[] = [];
              const results = await processWaveBatch(
                actor,
                batch,
                transport,
                waveSuccesses,
              );

              // Commit ALL succeeded items in this wave in 1 bulk outbox delete + 1 reconciliation tx
              if (waveSuccesses.length > 0) {
                const commitTs = nowMs();
                const stillQueuedEntityIds = await outboxRepo.markSyncedBatch(
                  actor.scope,
                  waveSuccesses.map((s) => s.item.opId),
                  commitTs,
                );
                const toReconcile: Array<{
                  schoolId: string;
                  entity: SyncEntity;
                  entityId: string;
                  remoteRecord: Record<string, unknown>;
                }> = [];
                for (const { item, pushRes } of waveSuccesses) {
                  if (item.operation === "delete" || !pushRes?.serverRecord) {
                    continue;
                  }
                  const normalized = normalizeServerRecord(
                    pushRes.serverRecord,
                  );
                  if (!normalized || Object.keys(normalized).length === 0) {
                    continue;
                  }
                  const canonicalId =
                    typeof normalized.id === "string" && normalized.id
                      ? normalized.id
                      : item.entityId;
                  if (
                    stillQueuedEntityIds.has(item.entityId) ||
                    stillQueuedEntityIds.has(canonicalId)
                  ) {
                    continue;
                  }
                  toReconcile.push({
                    schoolId: item.schoolId,
                    entity: item.entity,
                    entityId: canonicalId,
                    remoteRecord: {
                      ...normalized,
                      ...(typeof pushRes.serverVersion === "number"
                        ? { version: pushRes.serverVersion }
                        : {}),
                    },
                  });
                }
                if (toReconcile.length > 0) {
                  const nowIso = new Date(commitTs).toISOString();
                  try {
                    await db.transaction(
                      "rw",
                      [
                        db.school,
                        db.students,
                        db.attendance,
                        db.flnPhases,
                        db.mtrRecords,
                      ],
                      async () => {
                        const deferredAttStudents = new Set<string>();
                        for (const rec of toReconcile) {
                          await applyRemoteEntityLocallyInTx({
                            schoolId: rec.schoolId,
                            entity: rec.entity,
                            entityId: rec.entityId,
                            remoteRecord: rec.remoteRecord,
                            nowIso,
                            deferAttendanceRecalc: deferredAttStudents,
                          });
                        }
                        if (deferredAttStudents.size > 0) {
                          await recomputeStudentAttendanceBatchInTx(
                            actor.scope.schoolId,
                            deferredAttStudents,
                          );
                        }
                      },
                    );
                  } catch (reconcileErr) {
                    reportError(
                      reconcileErr,
                      "syncService.reconcileWavePushResults",
                    );
                  }
                }
              }

              for (let i = 0; i < results.length; i += 1) {
                const batchItem = batch[i];
                if (!batchItem) continue;
                const outcome = results[i];
                attempted += 1;
                if (outcome === "synced") synced += 1;
                else if (outcome === "retried") {
                  retried += 1;
                  deferredOpIds.add(batchItem.opId);
                } else if (outcome === "dead") {
                  deadLettered += 1;
                  deferredOpIds.add(batchItem.opId);
                } else if (outcome === "conflict_manual") {
                  conflictsQueued += 1;
                  deferredOpIds.add(batchItem.opId);
                } else if (outcome === "auto_merged") autoMerged += 1;
              }
              notify();
            }

            const finalStatus = stoppedByCircuit ? "circuit_open" : "completed";
            const summary: SyncDrainSummary = {
              status: finalStatus,
              recoveredInflight: recovered,
              attempted,
              synced,
              retried,
              deadLettered,
              conflictsQueued,
              autoMerged,
              circuit: circuitBreaker.getSnapshot(nowMs()),
            };
            logger[stoppedByCircuit ? "warn" : "info"]("sync.transition", {
              actorId: actor.userId,
              schoolId: actor.scope.schoolId,
              fromStatus: "draining",
              toStatus: finalStatus,
              attempted,
              synced,
              retried,
              deadLettered,
              conflictsQueued,
              autoMerged,
              circuitState: summary.circuit.state,
            });
            Object.assign(logMeta, {
              status: finalStatus,
              attempted,
              synced,
              retried,
              deadLettered,
            });
            return summary;
          });
        } finally {
          draining = false;
          notify();
        }
      },
    });
  }

  async function replayDeadItem(
    actor: Actor,
    opId: string,
    patchedPayload?: Record<string, unknown>,
  ): Promise<SyncOutboxRecord> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.replayDeadItem",
      opId,
      fn: async () => {
        assertCan(actor, "update", {
          type: "student",
          schoolId: actor.scope.schoolId,
          resourceId: opId,
        });
        const replayed = await outboxRepo.replayDeadItem(
          actor.scope,
          opId,
          patchedPayload,
        );
        notifyCrossTabMutation("sync_outbox_replay", { opId });
        notify();
        return replayed;
      },
    });
  }

  async function resolveConflict(
    actor: Actor,
    conflictId: string,
    choice: "local" | "remote",
  ): Promise<void> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.resolveConflict",
      meta: { conflictId, choice },
      fn: async (logMeta) => {
        assertCan(actor, "update", {
          type: "student",
          schoolId: actor.scope.schoolId,
          resourceId: conflictId,
        });

        const conflict = await db.syncConflicts.get(conflictId);
        if (!conflict || conflict.schoolId !== actor.scope.schoolId) {
          throw new NotFoundError({
            code: "SYNC_CONFLICT_NOT_FOUND",
            userMessage: {
              bn: `দ্বন্দ্ব রেকর্ড পাওয়া যায়নি (${conflictId})`,
              en: `Sync conflict "${conflictId}" not found`,
            },
            context: { conflictId },
          });
        }

        const nowIso = new Date(nowMs()).toISOString();
        const nextOpId =
          choice === "local" ? generateUuidV7(nowMs()) : conflict.opId;
        await db.transaction(
          "rw",
          [
            db.students,
            db.attendance,
            db.flnPhases,
            db.mtrRecords,
            db.school,
            db.syncOutbox,
            db.syncConflicts,
          ],
          async () => {
            const related = await db.syncConflicts
              .where("opId")
              .equals(conflict.opId)
              .toArray();
            const nextStatus =
              choice === "local" ? "resolved_local" : "resolved_remote";
            for (const r of related) {
              if (r.schoolId === actor.scope.schoolId) {
                await db.syncConflicts.put({
                  ...r,
                  status: nextStatus,
                  resolvedAt: nowIso,
                });
              }
            }

            if (choice === "remote") {
              await applyRemoteEntityLocallyInTx({
                schoolId: actor.scope.schoolId,
                entity: conflict.entity,
                entityId: conflict.entityId,
                remoteRecord: conflict.remoteRecord,
                nowIso,
              });
              await db.syncOutbox.delete(conflict.opId);
            } else {
              const mergedPayload = {
                ...conflict.remoteRecord,
                ...conflict.localPayload,
                version: conflict.serverVersion,
              };
              await db.syncOutbox.delete(conflict.opId);
              await db.syncOutbox.put({
                opId: nextOpId,
                schoolId: actor.scope.schoolId,
                actorId: actor.userId,
                entity: conflict.entity,
                entityId: conflict.entityId,
                classId: conflict.classId,
                operation: "upsert",
                baseVersion: conflict.serverVersion,
                baseSnapshot: conflict.remoteRecord,
                payload: mergedPayload,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          },
        );
        logger.info("sync.transition", {
          opId: nextOpId,
          actorId: actor.userId,
          schoolId: actor.scope.schoolId,
          entity: conflict.entity,
          entityId: conflict.entityId,
          fromStatus: "conflict",
          toStatus: choice === "local" ? "pending" : "resolved_remote",
        });
        logMeta.opId = nextOpId;
        notify();
      },
    });
  }

  async function drainUntilSettled(
    actor: Actor,
    maxPasses = 20,
  ): Promise<number> {
    let totalSynced = 0;
    for (let pass = 0; pass < maxPasses; pass += 1) {
      const summary = await drainOnce(actor);
      totalSynced += summary.synced;
      if (summary.status !== "completed" || summary.synced === 0) {
        break;
      }
    }
    return totalSynced;
  }

  async function backfillLocalToCloud(
    actor: Actor,
  ): Promise<SyncBackfillResult> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.backfillLocalToCloud",
      fn: async () => {
        if (!isAdminSyncController(actor)) {
          throw new AuthzError(
            {
              allow: false,
              reason: "শুধুমাত্র অ্যাডমিন ডেটা ক্লাউডে সিঙ্ক করতে পারবেন",
              code: "FORBIDDEN",
            },
            "FORBIDDEN",
          );
        }
        assertCan(actor, "update", {
          type: "student",
          schoolId: actor.scope.schoolId,
          resourceId: "backfill",
        });
        const schoolId = actor.scope.schoolId;
        const baseMs = nowMs();
        let seq = 0;
        let queuedSchool = 0;
        let queuedStudents = 0;
        let queuedDependent = 0;
        let clearedDead = 0;
        let clearedConflicts = 0;
        let skippedUnchanged = 0;
        const activeStudentIds = new Set<string>();
        let remoteSchoolById: Record<string, unknown> | undefined;
        const remoteStudentsById = new Map<string, Record<string, unknown>>();
        const remoteAttendanceById = new Map<string, Record<string, unknown>>();
        const remoteFlnById = new Map<string, Record<string, unknown>>();
        const remoteMtrById = new Map<string, Record<string, unknown>>();

        // Best-effort remote snapshot check so stale/graduated/soft-deleted remote students
        // and any colliding active remote occupants vacate UNIQUE(school_id, class_id, roll)
        // BEFORE local students are pushed (permanently prevents 23505 roll collisions).
        const staleRemoteStudents: Array<{
          id: string;
          classId: number;
          archiveRoll: number;
          record: Record<string, unknown>;
        }> = [];
        const collidingActiveRemoteStudents: Array<{
          id: string;
          classId: number;
          tempRoll: number;
          record: Record<string, unknown>;
        }> = [];
        let localStudentsAll = (await db.students.toArray()).filter(
          (s) => !s.schoolId || s.schoolId === schoolId,
        );
        const localIdSet = new Set(localStudentsAll.map((s) => s.id));
        const localSlotOwner = new Map<string, string>();
        for (const st of localStudentsAll) {
          localSlotOwner.set(`${st.classId}:${st.roll}`, st.id);
        }
        const transport = resolveTransport();
        if (transport?.pullSchoolSnapshot) {
          try {
            const remoteSnap = await runBounded((signal) =>
              transport.pullSchoolSnapshot!(schoolId, { signal }),
            );

            for (const row of remoteSnap.schools ?? []) {
              const norm = normalizeServerRecord(row) ?? row;
              if (typeof norm.id === "string" && norm.id === schoolId) {
                remoteSchoolById = norm;
              }
            }
            for (const row of remoteSnap.students ?? []) {
              const norm = normalizeServerRecord(row) ?? row;
              if (typeof norm.id === "string" && norm.id) {
                remoteStudentsById.set(norm.id, norm);
              }
            }
            for (const row of remoteSnap.attendance ?? []) {
              const norm = normalizeServerRecord(row) ?? row;
              if (typeof norm.id === "string" && norm.id) {
                remoteAttendanceById.set(norm.id, norm);
              }
            }
            for (const row of remoteSnap.flnPhases ?? []) {
              const norm = normalizeServerRecord(row) ?? row;
              if (typeof norm.id === "string" && norm.id) {
                remoteFlnById.set(norm.id, norm);
              }
            }
            for (const row of remoteSnap.mtrRecords ?? []) {
              const norm = normalizeServerRecord(row) ?? row;
              if (typeof norm.id === "string" && norm.id) {
                remoteMtrById.set(norm.id, norm);
              }
            }

            // Reconcile local student UUIDs to canonical active remote UUIDs when
            // (classId, roll) matches (e.g. Excel imported on a fresh device before
            // initial pull). Prevents unnecessary remote deletions, 23505 roll
            // collisions, and orphaned remote attendance/FLN/MTR records.
            const activeRemoteBySlot = new Map<string, string>();
            for (const row of remoteSnap.students) {
              const norm = normalizeServerRecord(row) ?? row;
              const rid = typeof norm.id === "string" ? norm.id : "";
              const rClass = Number(norm.classId);
              const rRoll = Number(norm.roll);
              if (
                rid &&
                !norm.deletedAt &&
                Number.isFinite(rClass) &&
                Number.isFinite(rRoll) &&
                rRoll < PARKED_ROLL_THRESHOLD
              ) {
                activeRemoteBySlot.set(`${rClass}:${rRoll}`, rid);
              }
            }
            const idRemap = new Map<string, string>();
            for (const st of localStudentsAll) {
              const remoteCanonicalId = activeRemoteBySlot.get(
                `${st.classId}:${st.roll}`,
              );
              if (
                remoteCanonicalId &&
                remoteCanonicalId !== st.id &&
                !localIdSet.has(remoteCanonicalId)
              ) {
                idRemap.set(st.id, remoteCanonicalId);
              }
            }
            if (idRemap.size > 0) {
              await db.transaction(
                "rw",
                [db.students, db.attendance, db.flnPhases, db.mtrRecords],
                async () => {
                  for (const [oldId, newId] of idRemap.entries()) {
                    const st = await db.students.get(oldId);
                    if (!st) continue;
                    await db.students.delete(oldId);
                    await db.students.put({ ...st, id: newId });
                  }
                  const [attAll, flnAll, mtrAll] = await Promise.all([
                    db.attendance.toArray(),
                    db.flnPhases.toArray(),
                    db.mtrRecords.toArray(),
                  ]);
                  for (const a of attAll) {
                    const mapped = idRemap.get(a.studentId);
                    if (mapped) {
                      await db.attendance.put({ ...a, studentId: mapped });
                    }
                  }
                  for (const f of flnAll) {
                    const mapped = idRemap.get(f.studentId);
                    if (mapped) {
                      await db.flnPhases.put({ ...f, studentId: mapped });
                    }
                  }
                  for (const m of mtrAll) {
                    const mapped = idRemap.get(m.studentId);
                    if (mapped) {
                      await db.mtrRecords.put({ ...m, studentId: mapped });
                    }
                  }
                },
              );
              localStudentsAll = (await db.students.toArray()).filter(
                (s) => !s.schoolId || s.schoolId === schoolId,
              );
              localIdSet.clear();
              localSlotOwner.clear();
              for (const st of localStudentsAll) {
                localIdSet.add(st.id);
                localSlotOwner.set(`${st.classId}:${st.roll}`, st.id);
              }
            }

            const usedRollsByClass = new Map<number, Set<number>>();
            const getUsed = (cid: number): Set<number> => {
              let set = usedRollsByClass.get(cid);
              if (!set) {
                set = new Set<number>();
                usedRollsByClass.set(cid, set);
              }
              return set;
            };
            for (const row of remoteSnap.students) {
              const norm = normalizeServerRecord(row) ?? row;
              const cid = Number(norm.classId);
              const roll = Number(norm.roll);
              if (Number.isFinite(cid) && Number.isFinite(roll)) {
                getUsed(cid).add(roll);
              }
            }
            for (const row of remoteSnap.students) {
              const norm = normalizeServerRecord(row) ?? row;
              const id = typeof norm.id === "string" ? norm.id : "";
              const rawClass = Number(norm.classId);
              const rawRoll = Number(norm.roll);
              if (
                !id ||
                !Number.isFinite(rawClass) ||
                !Number.isFinite(rawRoll)
              ) {
                continue;
              }
              if (!localIdSet.has(id) || Boolean(norm.deletedAt)) {
                if (rawRoll < PARKED_ROLL_THRESHOLD) {
                  staleRemoteStudents.push({
                    id,
                    classId: rawClass,
                    archiveRoll: allocateFreeRoll(
                      getUsed(rawClass),
                      PARKED_ROLL_THRESHOLD + 1,
                    ),
                    record: norm,
                  });
                }
              } else {
                const desiredOwner = localSlotOwner.get(
                  `${rawClass}:${rawRoll}`,
                );
                if (desiredOwner && desiredOwner !== id) {
                  collidingActiveRemoteStudents.push({
                    id,
                    classId: rawClass,
                    tempRoll: allocateFreeRoll(
                      getUsed(rawClass),
                      TEMP_PARK_ROLL_START + 1,
                    ),
                    record: norm,
                  });
                }
              }
            }
          } catch {
            // Non-fatal: proceed with ordered local push
          }
        }

        // Order students by classId DESC (Class 5 -> Class 1), then roll ASC,
        // so higher classes vacate UNIQUE(school_id, class_id, roll) slots first.
        const orderedLocalStudents = [...localStudentsAll].sort((a, b) => {
          if (b.classId !== a.classId) return b.classId - a.classId;
          return a.roll - b.roll;
        });

        // Phase 1: Clear stale pending/failed/dead items & unresolved conflicts for this school,
        // then enqueue school + stale remote deletes + ordered active local students.
        await db.transaction(
          "rw",
          [db.school, db.students, db.syncOutbox, db.syncConflicts],
          async () => {
            const existingOutbox = await db.syncOutbox
              .where("schoolId")
              .equals(schoolId)
              .toArray();
            for (const row of existingOutbox) {
              if (
                row.status === "dead" ||
                row.status === "failed" ||
                row.status === "pending"
              ) {
                await db.syncOutbox.delete(row.opId);
                if (row.status === "dead" || row.status === "failed") {
                  clearedDead += 1;
                }
              }
            }

            const existingConflicts = await db.syncConflicts
              .where("schoolId")
              .equals(schoolId)
              .toArray();
            for (const conflict of existingConflicts) {
              if (conflict.status === "unresolved") {
                await db.syncConflicts.delete(conflict.id);
                clearedConflicts += 1;
              }
            }

            const schoolRow = await db.school.get(schoolId);
            if (
              schoolRow &&
              recordsMatchFields(
                schoolRow as unknown as Record<string, unknown>,
                remoteSchoolById,
                SCHOOL_DIFF_FIELDS,
              )
            ) {
              skippedUnchanged += 1;
            } else if (schoolRow) {
              const ts = baseMs + seq++;
              const iso = new Date(ts).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(ts),
                schoolId,
                actorId: actor.userId,
                entity: "school",
                entityId: schoolRow.id,
                operation: "upsert",
                payload: { ...schoolRow } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: iso,
                updatedAt: iso,
              });
              queuedSchool += 1;
            }

            for (const stale of staleRemoteStudents) {
              const parkTs = baseMs + seq++;
              const parkIso = new Date(parkTs).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(parkTs),
                schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: stale.id,
                classId: stale.classId,
                operation: "upsert",
                payload: {
                  ...stale.record,
                  id: stale.id,
                  classId: stale.classId,
                  roll: stale.archiveRoll,
                },
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: parkIso,
                updatedAt: parkIso,
              });
              const delTs = baseMs + seq++;
              const delIso = new Date(delTs).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(delTs),
                schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: stale.id,
                classId: stale.classId,
                operation: "delete",
                payload: { id: stale.id },
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: delIso,
                updatedAt: delIso,
              });
            }

            for (const col of collidingActiveRemoteStudents) {
              const parkTs = baseMs + seq++;
              const parkIso = new Date(parkTs).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(parkTs),
                schoolId,
                actorId: actor.userId,
                entity: "student",
                entityId: col.id,
                classId: col.classId,
                operation: "upsert",
                payload: {
                  ...col.record,
                  id: col.id,
                  classId: col.classId,
                  roll: col.tempRoll,
                },
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: parkIso,
                updatedAt: parkIso,
              });
            }
          },
        );

        notify();
        const phase1aHasWork =
          queuedSchool > 0 ||
          staleRemoteStudents.length > 0 ||
          collidingActiveRemoteStudents.length > 0;
        const phase1aSynced = phase1aHasWork
          ? await drainUntilSettled(actor)
          : 0;

        // Phase 1B: Now that all stale/colliding remote slots are vacated on Postgres,
        // enqueue and drain ordered active local students (Class 5 -> Class 1).
        const collidingIdSet = new Set(
          collidingActiveRemoteStudents.map((c) => c.id),
        );
        const phase1bBaseMs = nowMs();
        let phase1bSeq = 0;
        await db.transaction("rw", [db.syncOutbox], async () => {
          for (const student of orderedLocalStudents) {
            activeStudentIds.add(student.id);
            if (
              !collidingIdSet.has(student.id) &&
              recordsMatchFields(
                student as unknown as Record<string, unknown>,
                remoteStudentsById.get(student.id),
                STUDENT_DIFF_FIELDS,
              )
            ) {
              skippedUnchanged += 1;
              continue;
            }
            const ts = phase1bBaseMs + phase1bSeq++;
            const iso = new Date(ts).toISOString();
            await db.syncOutbox.put({
              opId: generateUuidV7(ts),
              schoolId,
              actorId: actor.userId,
              entity: "student",
              entityId: student.id,
              classId: student.classId,
              operation: "upsert",
              payload: { ...student } as Record<string, unknown>,
              status: "pending",
              attempts: 0,
              nextAttemptAt: 0,
              createdAt: iso,
              updatedAt: iso,
            });
            queuedStudents += 1;
          }
        });

        notify();
        const phase1Synced =
          phase1aSynced +
          (queuedStudents > 0 ? await drainUntilSettled(actor) : 0);

        // Phase 2: Enqueue dependent child records (attendance, FLN, MTR) only for active students,
        // after parent students have been drained to Supabase.
        const phase2BaseMs = nowMs();
        let phase2Seq = 0;
        await db.transaction(
          "rw",
          [db.attendance, db.flnPhases, db.mtrRecords, db.syncOutbox],
          async () => {
            const [attendanceRows, flnRows, mtrRows] = await Promise.all([
              db.attendance.toArray(),
              db.flnPhases.toArray(),
              db.mtrRecords.toArray(),
            ]);

            for (const row of attendanceRows) {
              if (row.schoolId && row.schoolId !== schoolId) continue;
              if (!activeStudentIds.has(row.studentId)) continue;
              if (
                recordsMatchFields(
                  row as unknown as Record<string, unknown>,
                  remoteAttendanceById.get(row.id),
                  ATTENDANCE_DIFF_FIELDS,
                )
              ) {
                skippedUnchanged += 1;
                continue;
              }
              const ts = phase2BaseMs + phase2Seq++;
              const iso = new Date(ts).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(ts),
                schoolId,
                actorId: actor.userId,
                entity: "attendance",
                entityId: row.id,
                classId: row.classId,
                operation: "upsert",
                payload: { ...row } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: iso,
                updatedAt: iso,
              });
              queuedDependent += 1;
            }

            for (const row of flnRows) {
              if (row.schoolId && row.schoolId !== schoolId) continue;
              if (!activeStudentIds.has(row.studentId)) continue;
              if (
                recordsMatchFields(
                  row as unknown as Record<string, unknown>,
                  remoteFlnById.get(row.id),
                  FLN_DIFF_FIELDS,
                )
              ) {
                skippedUnchanged += 1;
                continue;
              }
              const ts = phase2BaseMs + phase2Seq++;
              const iso = new Date(ts).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(ts),
                schoolId,
                actorId: actor.userId,
                entity: "fln",
                entityId: row.id,
                classId: row.classId,
                operation: "upsert",
                payload: { ...row } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: iso,
                updatedAt: iso,
              });
              queuedDependent += 1;
            }

            for (const row of mtrRows) {
              if (row.schoolId && row.schoolId !== schoolId) continue;
              if (!activeStudentIds.has(row.studentId)) continue;
              if (
                recordsMatchFields(
                  row as unknown as Record<string, unknown>,
                  remoteMtrById.get(row.id),
                  MTR_DIFF_FIELDS,
                )
              ) {
                skippedUnchanged += 1;
                continue;
              }
              const ts = phase2BaseMs + phase2Seq++;
              const iso = new Date(ts).toISOString();
              await db.syncOutbox.put({
                opId: generateUuidV7(ts),
                schoolId,
                actorId: actor.userId,
                entity: "mtr",
                entityId: row.id,
                classId: row.classId,
                operation: "upsert",
                payload: { ...row } as Record<string, unknown>,
                status: "pending",
                attempts: 0,
                nextAttemptAt: 0,
                createdAt: iso,
                updatedAt: iso,
              });
              queuedDependent += 1;
            }
          },
        );

        notify();
        const phase2Synced =
          queuedDependent > 0 ? await drainUntilSettled(actor) : 0;

        notifyCrossTabMutation("sync_backfill", { schoolId });
        notify();
        const totalQueued =
          queuedSchool +
          queuedStudents +
          queuedDependent +
          staleRemoteStudents.length +
          collidingActiveRemoteStudents.length;
        return {
          queuedSchool,
          queuedStudents,
          queuedDependent,
          clearedDead,
          clearedConflicts,
          synced: phase1Synced + phase2Synced,
          skippedUnchanged,
          alreadyUpToDate:
            totalQueued === 0 && clearedDead === 0 && clearedConflicts === 0,
        };
      },
    });
  }

  async function exportDeadLetterJson(actor: Actor): Promise<string> {
    return runLoggedServiceCall({
      actor,
      operation: "sync.exportDeadLetterJson",
      fn: async () => {
        assertCan(actor, "export", {
          type: "backup",
          schoolId: actor.scope.schoolId,
          resourceId: "sync-dead-letter",
        });
        const deadItems = await outboxRepo.list(actor.scope, "dead");
        return JSON.stringify(
          {
            exportedAt: new Date(nowMs()).toISOString(),
            schoolId: actor.scope.schoolId,
            count: deadItems.length,
            items: deadItems,
          },
          null,
          2,
        );
      },
    });
  }

  async function applyRealtimeChange(
    schoolId: string,
    event: RealtimeChangeEvent,
  ): Promise<void> {
    const row = event.record ?? event.oldRecord;
    const entityId = typeof row?.id === "string" ? row.id : "";
    if (!entityId) return;

    const entityMap: Record<RealtimeChangeEvent["table"], SyncEntity> = {
      schools: "school",
      students: "student",
      attendance: "attendance",
      fln_phases: "fln",
      mtr_records: "mtr",
      profiles: "user",
    };
    const entity = entityMap[event.table];

    // Never clobber an entity that has an unsent local outbox edit waiting to push.
    const pendingForSchool = await db.syncOutbox
      .where("[schoolId+status]")
      .anyOf([
        [schoolId, "pending"],
        [schoolId, "inflight"],
        [schoolId, "failed"],
      ])
      .toArray();
    const hasPendingLocal = pendingForSchool.some(
      (o) =>
        o.entityId === entityId &&
        (o.entity === entity || (entity === "student" && o.entity === "marks")),
    );
    if (hasPendingLocal) return;

    // Suppress Supabase Realtime self-echo for mutations this tab just pushed.
    if (
      event.eventType !== "DELETE" &&
      !event.record?.deletedAt &&
      isRecentSelfEcho(entity, entityId, event.record?.version)
    ) {
      return;
    }

    const nowIso = new Date(nowMs()).toISOString();
    await db.transaction(
      "rw",
      [db.school, db.students, db.attendance, db.flnPhases, db.mtrRecords],
      async () => {
        const isDeleted =
          event.eventType === "DELETE" || Boolean(event.record?.deletedAt);
        if (isDeleted) {
          if (entity === "student") await db.students.delete(entityId);
          else if (entity === "attendance") {
            const existingAtt = await db.attendance.get(entityId);
            await db.attendance.delete(entityId);
            const affectedStudentId =
              existingAtt?.studentId ??
              (typeof event.record?.studentId === "string"
                ? event.record.studentId
                : undefined);
            if (affectedStudentId) {
              await recomputeStudentAttendanceBatchInTx(schoolId, [
                affectedStudentId,
              ]);
            }
          } else if (entity === "fln") await db.flnPhases.delete(entityId);
          else if (entity === "mtr") await db.mtrRecords.delete(entityId);
          return;
        }
        if (
          entity === "student" &&
          Number(event.record?.roll) >= PARKED_ROLL_THRESHOLD
        ) {
          return;
        }
        if (event.record) {
          await applyRemoteEntityLocallyInTx({
            schoolId,
            entity,
            entityId,
            remoteRecord: event.record,
            nowIso,
          });
        }
      },
    );
  }

  async function pullRemoteSnapshot(
    actor: Actor,
    opts?: { forceFull?: boolean },
  ): Promise<number> {
    if (pulling || !isOnline()) return 0;
    const transport = resolveTransport();
    if (!transport?.pullSchoolSnapshot) return 0;

    pulling = true;
    try {
      const schoolId = actor.scope.schoolId;
      const cursorKey = `syncPullCursor:${schoolId}`;
      let sinceIso: string | undefined;
      if (!opts?.forceFull) {
        try {
          const metaRow = await db.meta.get(cursorKey);
          if (typeof metaRow?.value === "string" && metaRow.value.length > 0) {
            sinceIso = metaRow.value;
          }
        } catch {
          // Proceed with full pull if meta read fails
        }
      }

      const pullStartedMs = nowMs();
      const snapshot = await runBounded((signal) =>
        transport.pullSchoolSnapshot!(schoolId, { signal, sinceIso }),
      );

      const totalReturned =
        snapshot.schools.length +
        snapshot.students.length +
        snapshot.attendance.length +
        snapshot.flnPhases.length +
        snapshot.mtrRecords.length;

      // Fast path: 0 delta rows returned -> skip ALL IndexedDB write transactions!
      if (totalReturned === 0) {
        if (!sinceIso) {
          const initialCursor = new Date(
            Math.max(0, pullStartedMs - DELTA_CURSOR_OVERLAP_MS),
          ).toISOString();
          await db.meta
            .put({
              key: cursorKey,
              value: initialCursor,
              updatedAt: new Date(pullStartedMs).toISOString(),
            })
            .catch(() => {});
        }
        return 0;
      }

      const pendingOutbox = await db.syncOutbox
        .where("[schoolId+status]")
        .anyOf([
          [schoolId, "pending"],
          [schoolId, "inflight"],
          [schoolId, "failed"],
        ])
        .toArray();
      const protectedIds = new Set<string>();
      for (const item of pendingOutbox) {
        protectedIds.add(`${item.entity}:${item.entityId}`);
        if (item.entity === "marks") {
          protectedIds.add(`student:${item.entityId}`);
        }
      }

      let applied = 0;
      const nowIso = new Date(nowMs()).toISOString();
      const applyEntityRows = async (
        entity: SyncEntity,
        rows: readonly Record<string, unknown>[],
      ) => {
        if (rows.length === 0) return;
        const applyRow = async (
          row: Record<string, unknown>,
          deferAttSet?: Set<string>,
        ) => {
          const id = typeof row.id === "string" ? row.id : "";
          if (!id || protectedIds.has(`${entity}:${id}`)) return;
          if (
            entity === "student" &&
            !row.deletedAt &&
            Number(row.roll) >= PARKED_ROLL_THRESHOLD
          ) {
            return;
          }
          if (row.deletedAt) {
            if (entity === "student") await db.students.delete(id);
            else if (entity === "attendance") {
              const existingAtt = await db.attendance.get(id);
              await db.attendance.delete(id);
              const affectedStudentId =
                existingAtt?.studentId ??
                (typeof row.studentId === "string" ? row.studentId : undefined);
              if (affectedStudentId) {
                if (deferAttSet) {
                  deferAttSet.add(affectedStudentId);
                } else {
                  await recomputeStudentAttendanceBatchInTx(schoolId, [
                    affectedStudentId,
                  ]);
                }
              }
            } else if (entity === "fln") await db.flnPhases.delete(id);
            else if (entity === "mtr") await db.mtrRecords.delete(id);
            applied += 1;
            return;
          }
          await applyRemoteEntityLocallyInTx({
            schoolId,
            entity,
            entityId: id,
            remoteRecord: row,
            nowIso,
            deferAttendanceRecalc: deferAttSet,
          });
          applied += 1;
        };

        try {
          await db.transaction(
            "rw",
            [
              db.school,
              db.students,
              db.attendance,
              db.flnPhases,
              db.mtrRecords,
            ],
            async () => {
              const deferAttSet =
                entity === "attendance" ? new Set<string>() : undefined;
              for (const row of rows) {
                await applyRow(row, deferAttSet);
              }
              if (deferAttSet && deferAttSet.size > 0) {
                await recomputeStudentAttendanceBatchInTx(
                  schoolId,
                  deferAttSet,
                );
              }
            },
          );
        } catch (batchErr) {
          reportError(batchErr, `syncService.pullRemoteSnapshot.${entity}`);
          // Fallback: isolate per-row so one malformed row never blocks valid rows.
          for (const row of rows) {
            try {
              await db.transaction(
                "rw",
                [
                  db.school,
                  db.students,
                  db.attendance,
                  db.flnPhases,
                  db.mtrRecords,
                ],
                async () => {
                  await applyRow(row);
                },
              );
            } catch (rowErr) {
              reportError(
                rowErr,
                `syncService.pullRemoteSnapshot.${entity}.row`,
              );
            }
          }
        }
      };

      await applyEntityRows("school", snapshot.schools);
      await applyEntityRows("student", snapshot.students);
      await applyEntityRows("attendance", snapshot.attendance);
      await applyEntityRows("fln", snapshot.flnPhases);
      await applyEntityRows("mtr", snapshot.mtrRecords);

      // Advance incremental delta cursor (2s overlap protects against clock skew)
      const parsedServerMs = snapshot.serverCursorIso
        ? Date.parse(snapshot.serverCursorIso)
        : NaN;
      const candidateCursorMs = Number.isFinite(parsedServerMs)
        ? Math.max(0, parsedServerMs - DELTA_CURSOR_OVERLAP_MS)
        : Math.max(0, pullStartedMs - DELTA_CURSOR_OVERLAP_MS);
      const prevCursorMs = sinceIso ? Date.parse(sinceIso) : 0;
      const nextCursorMs = Math.max(
        Number.isFinite(prevCursorMs) ? prevCursorMs : 0,
        candidateCursorMs,
      );
      if (nextCursorMs > 0) {
        await db.meta
          .put({
            key: cursorKey,
            value: new Date(nextCursorMs).toISOString(),
            updatedAt: nowIso,
          })
          .catch(() => {});
      }

      if (applied > 0) {
        notify();
      }
      return applied;
    } catch (err) {
      reportError(err, "syncService.pullRemoteSnapshot");
      return 0;
    } finally {
      pulling = false;
    }
  }

  function getState(): SyncRuntimeState {
    return {
      online: isOnline(),
      draining,
      configured: resolveTransport() !== null,
      envConfigured: readSupabaseEnvConfig() !== null,
      realtimeConnected,
      circuit: circuitBreaker.getSnapshot(nowMs()),
      lastSyncAttemptAt,
      lastSyncError,
    };
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }

  async function syncSelectedItems(
    actor: Actor,
    opIds: readonly string[],
  ): Promise<SyncDrainSummary> {
    if (!isAdminSyncController(actor)) {
      throw new AuthzError(
        {
          allow: false,
          reason: "শুধুমাত্র অ্যাডমিন নির্বাচিত ডেটা সিঙ্ক করতে পারবেন",
          code: "FORBIDDEN",
        },
        "FORBIDDEN",
      );
    }
    const existingOutbox = await outboxRepo.list(actor.scope);
    const deadSelected = existingOutbox.filter(
      (item) => item.status === "dead" && opIds.includes(item.opId),
    );
    for (const dead of deadSelected) {
      await outboxRepo
        .replayDeadItem(actor.scope, dead.opId)
        .catch(() => undefined);
    }
    return drainOnce(actor, {
      ignoreBackoff: true,
      forceProbe: true,
      onlyOpIds: opIds,
    });
  }

  async function discardOutboxItems(
    actor: Actor,
    opIds: readonly string[],
  ): Promise<number> {
    if (!isAdminSyncController(actor)) {
      throw new AuthzError(
        {
          allow: false,
          reason: "শুধুমাত্র অ্যাডমিন অপেক্ষমাণ ডেটা বাতিল করতে পারবেন",
          code: "FORBIDDEN",
        },
        "FORBIDDEN",
      );
    }
    const removed = await outboxRepo.discardOutboxItems(actor.scope, opIds);
    if (removed > 0) notify();
    return removed;
  }

  return {
    recoverInterrupted,
    drainOnce,
    syncSelectedItems,
    discardOutboxItems,
    pullRemoteSnapshot,
    backfillLocalToCloud,
    replayDeadItem,
    resolveConflict,
    exportDeadLetterJson,
    getState,
    subscribe,
    getCounts: (actor: Actor): Promise<OutboxCounts> =>
      outboxRepo.getCounts(actor.scope),
    listOutbox: (actor: Actor): Promise<SyncOutboxRecord[]> =>
      outboxRepo.list(actor.scope),
    listConflicts: (actor: Actor): Promise<SyncConflictRecord[]> =>
      outboxRepo.listConflicts(actor.scope, true),
    scheduleJitteredDrain(actor: Actor): number {
      const jitterMs = computeReconnectDrainJitterMs(
        retryPolicy.reconnectJitterMaxMs,
        random,
      );
      setTimeout(() => {
        void drainOnce(actor);
      }, jitterMs);
      return jitterMs;
    },
    startWorker(actor: Actor, intervalMs = 5_000): () => void {
      let stopped = false;
      let instantPushTimer: ReturnType<typeof setTimeout> | null = null;
      let pendingDrainRequested = false;
      let lastPullAtMs = 0;

      const runDeltaPull = (force = false) => {
        if (stopped || !isOnline()) return Promise.resolve(0);
        const now = nowMs();
        const cooldown = realtimeConnected
          ? REALTIME_PULL_COOLDOWN_MS
          : POLLING_PULL_COOLDOWN_MS;
        if (!force && lastPullAtMs > 0 && now - lastPullAtMs < cooldown) {
          return Promise.resolve(0);
        }
        lastPullAtMs = now;
        return pullRemoteSnapshot(actor);
      };

      const canPush = canActorPushSync(actor);
      const runBackgroundDrain = () =>
        canPush
          ? drainOnce(actor, { onlyAuthorId: actor.userId })
          : Promise.resolve(null);

      const runInstantDrain = () => {
        if (stopped || !isOnline() || !canPush) return;
        if (draining) {
          pendingDrainRequested = true;
          return;
        }
        pendingDrainRequested = false;
        void runBackgroundDrain().finally(() => {
          if (!stopped && pendingDrainRequested && isOnline()) {
            pendingDrainRequested = false;
            scheduleInstantPush();
          }
        });
      };

      const scheduleInstantPush = () => {
        if (stopped || !isOnline()) return;
        if (draining) {
          pendingDrainRequested = true;
          return;
        }
        if (instantPushTimer !== null) {
          clearTimeout(instantPushTimer);
        }
        instantPushTimer = setTimeout(() => {
          instantPushTimer = null;
          runInstantDrain();
        }, 80);
      };

      // Live Supabase Realtime WebSocket stream (only when env + auth token provider are active)
      const env = readSupabaseEnvConfig();
      const realtime =
        env && deps.getAccessToken && deps.transport === undefined
          ? createSupabaseRealtimeClient({
              baseUrl: env.baseUrl,
              anonKey: env.anonKey,
              schoolId: actor.scope.schoolId,
              getAccessToken: deps.getAccessToken,
              onChange: (event) => {
                if (!stopped) {
                  void applyRealtimeChange(actor.scope.schoolId, event);
                }
              },
              onStatusChange: (isConn) => {
                realtimeConnected = isConn;
                notify();
              },
            })
          : null;

      broadcastFn = realtime ? (ev) => realtime.sendBroadcast(ev) : null;

      if (realtime && (!deps.hasAccessToken || deps.hasAccessToken())) {
        void realtime.connect();
      }
      void recoverInterrupted(actor).then(async () => {
        if (stopped) return;
        await runBackgroundDrain();
        if (stopped) return;
        await runDeltaPull(true);
      });

      const onOnline = () => {
        if (!stopped) {
          notify();
          void runBackgroundDrain().then(() => {
            if (!stopped) {
              void runDeltaPull(true);
              realtime?.reconnectNow();
            }
          });
        }
      };
      const onOffline = () => {
        realtimeConnected = false;
        notify();
      };
      const onVisibilityChange = () => {
        if (
          !stopped &&
          typeof document !== "undefined" &&
          document.visibilityState === "visible" &&
          isOnline()
        ) {
          void runBackgroundDrain().then(() => {
            if (!stopped) {
              void runDeltaPull(true);
              if (!realtimeConnected) {
                realtime?.reconnectNow();
              }
            }
          });
        }
      };
      if (typeof window !== "undefined") {
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
      }
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVisibilityChange);
      }
      const unsubLocalEnqueue = subscribeLocalOutboxEnqueued((schoolId) => {
        if (!stopped && schoolId === actor.scope.schoolId) {
          scheduleInstantPush();
        }
      });
      const unsubBulkImport = subscribeBulkLocalImport((schoolId) => {
        if (
          !stopped &&
          canPush &&
          schoolId === actor.scope.schoolId &&
          isOnline()
        ) {
          void backfillLocalToCloud(actor).catch((err) => {
            logger.warn("sync.bulk_backfill_failed", {
              schoolId,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        }
      });
      const unsubTab = subscribeCrossTabSync(() => {
        if (!stopped) scheduleInstantPush();
      });
      const unsubCloudAuth = subscribeCloudAuth(() => {
        notify();
        if (!stopped && hasStoredCloudSession()) {
          void runBackgroundDrain().then(() => {
            if (!stopped) {
              void runDeltaPull(true);
              void realtime?.refreshToken();
            }
          });
        }
      });
      const timer = setInterval(() => {
        const isHidden =
          typeof document !== "undefined" &&
          document.visibilityState === "hidden";
        if (!stopped && isOnline() && !isHidden) {
          void runBackgroundDrain().then(() => {
            if (!stopped) {
              void runDeltaPull(false);
            }
          });
        }
      }, intervalMs);

      return () => {
        stopped = true;
        if (instantPushTimer !== null) {
          clearTimeout(instantPushTimer);
          instantPushTimer = null;
        }
        clearInterval(timer);
        broadcastFn = null;
        realtime?.disconnect();
        realtimeConnected = false;
        unsubLocalEnqueue();
        unsubBulkImport();
        unsubTab();
        unsubCloudAuth();
        if (typeof window !== "undefined") {
          window.removeEventListener("online", onOnline);
          window.removeEventListener("offline", onOffline);
        }
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVisibilityChange);
        }
      };
    },
  };
}

export const defaultSyncCoordinator = createSyncCoordinator({
  getAccessToken: () => getValidCloudAccessToken(),
  hasAccessToken: () => hasStoredCloudSession(),
});
