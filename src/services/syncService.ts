import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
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
import { outboxRepo, type OutboxCounts } from "../repositories/outboxRepo";
import { runLoggedServiceCall } from "./serviceLogger";
import {
  createSupabaseHttpTransport,
  readSupabaseEnvConfig,
  SyncTransportError,
  type SyncTransport,
} from "../repositories/supabaseSyncGateway";
import type {
  AttendanceRecord,
  FLNPhaseRecord,
  MTRRecord,
  School,
  Student,
} from "../types";

export interface SyncDrainSummary {
  readonly status:
    | "completed"
    | "offline"
    | "circuit_open"
    | "unconfigured"
    | "already_draining";
  readonly recoveredInflight: number;
  readonly attempted: number;
  readonly synced: number;
  readonly retried: number;
  readonly deadLettered: number;
  readonly conflictsQueued: number;
  readonly autoMerged: number;
  readonly circuit: CircuitBreakerSnapshot;
}

export interface SyncRuntimeState {
  readonly online: boolean;
  readonly draining: boolean;
  readonly configured: boolean;
  readonly envConfigured?: boolean;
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
const DEFAULT_CONCURRENCY_CAP = 3;
const DEFAULT_MAX_BATCHES_PER_DRAIN = 100;

async function applyRemoteEntityLocallyInTx(params: {
  schoolId: string;
  entity: SyncEntity;
  entityId: string;
  remoteRecord: Record<string, unknown>;
  nowIso: string;
}): Promise<void> {
  const { schoolId, entity, entityId, remoteRecord, nowIso } = params;
  const serverVersion =
    typeof remoteRecord.version === "number" ? remoteRecord.version : 1;

  if (entity === "student" || entity === "marks") {
    const existing = await db.students.get(entityId);
    const merged: Student = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<Student>),
      id: entityId,
      schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as Student;
    await db.students.put(merged);
  } else if (entity === "attendance") {
    const existing = await db.attendance.get(entityId);
    const merged: AttendanceRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<AttendanceRecord>),
      id: entityId,
      schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as AttendanceRecord;
    await db.attendance.put(merged);
  } else if (entity === "fln") {
    const existing = await db.flnPhases.get(entityId);
    const merged: FLNPhaseRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<FLNPhaseRecord>),
      id: entityId,
      schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as FLNPhaseRecord;
    await db.flnPhases.put(merged);
  } else if (entity === "mtr") {
    const existing = await db.mtrRecords.get(entityId);
    const merged: MTRRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<MTRRecord>),
      id: entityId,
      schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as MTRRecord;
    await db.mtrRecords.put(merged);
  } else if (entity === "school") {
    const existing = await db.school.get(schoolId);
    const merged: School = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<School>),
      id: schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as School;
    await db.school.put(merged);
  }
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
  const concurrencyCap = Math.max(
    1,
    Math.floor(deps.concurrencyCap ?? DEFAULT_CONCURRENCY_CAP),
  );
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
  let recoveredOnce = false;
  let lastSyncAttemptAt: string | null = null;
  let lastSyncError: string | null = null;
  const listeners = new Set<() => void>();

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
    };
    let remoteRecord = tErr?.serverRecord;
    let serverVersion = tErr?.serverVersion;

    if (!remoteRecord) {
      const fetched = await runBounded((signal) =>
        transport.fetchEntity(item.schoolId, item.entity, item.entityId, {
          signal,
        }),
      );
      if (fetched.found && fetched.record) {
        remoteRecord = fetched.record;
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

  async function processSingleItem(
    actor: Actor,
    item: SyncOutboxRecord,
    transport: SyncTransport,
  ): Promise<
    "synced" | "retried" | "dead" | "conflict_manual" | "auto_merged"
  > {
    if (!isRemoteSyncEntity(item.entity)) {
      await outboxRepo.markSynced(actor.scope, item.opId, nowMs());
      return "synced";
    }
    try {
      await runBounded((signal) => transport.push(item, { signal }));
      await outboxRepo.markSynced(actor.scope, item.opId, nowMs());
      circuitBreaker.recordSuccess();
      lastSyncError = null;
      return "synced";
    } catch (err) {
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

      const delayMs = computeRetryDelayMs({
        attempts: item.attempts,
        retryAfterMs: cls.retryAfterMs,
        config: retryPolicy,
        random,
      });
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
    opts?: { ignoreBackoff?: boolean; forceProbe?: boolean },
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
              const claimCap = isHalfOpen ? 1 : concurrencyCap;
              const batch = await outboxRepo.claimNextPerEntityBatch(
                actor.scope,
                ts,
                claimCap,
                deferredOpIds,
              );
              if (batch.length === 0) break;

              lastSyncAttemptAt = new Date(ts).toISOString();
              const results = await Promise.all(
                batch.map((item) => processSingleItem(actor, item, transport)),
              );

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

  function getState(): SyncRuntimeState {
    return {
      online: isOnline(),
      draining,
      configured: resolveTransport() !== null,
      envConfigured: readSupabaseEnvConfig() !== null,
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

  return {
    recoverInterrupted,
    drainOnce,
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
    startWorker(actor: Actor, intervalMs = 30_000): () => void {
      let stopped = false;
      void recoverInterrupted(actor).then(() => {
        if (!stopped) void drainOnce(actor);
      });

      const onOnline = () => {
        if (!stopped) {
          const jitter = computeReconnectDrainJitterMs(
            retryPolicy.reconnectJitterMaxMs,
            random,
          );
          setTimeout(() => {
            if (!stopped) void drainOnce(actor);
          }, jitter);
        }
      };
      if (typeof window !== "undefined") {
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", notify);
      }
      const unsubTab = subscribeCrossTabSync(() => {
        if (!stopped) void drainOnce(actor);
      });
      const unsubCloudAuth = subscribeCloudAuth(() => {
        notify();
        if (!stopped && hasStoredCloudSession()) {
          void drainOnce(actor);
        }
      });
      const timer = setInterval(() => {
        if (!stopped) void drainOnce(actor);
      }, intervalMs);

      return () => {
        stopped = true;
        clearInterval(timer);
        unsubTab();
        unsubCloudAuth();
        if (typeof window !== "undefined") {
          window.removeEventListener("online", onOnline);
          window.removeEventListener("offline", notify);
        }
      };
    },
  };
}

export const defaultSyncCoordinator = createSyncCoordinator({
  getAccessToken: () => getValidCloudAccessToken(),
  hasAccessToken: () => hasStoredCloudSession(),
});
