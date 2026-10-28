import Dexie from "dexie";
import { db } from "../db/schema";
import { AuthzError, type Actor, type Scope } from "../auth/policy";
import {
  compareOutboxPriority,
  generateUuidV7,
  isRemoteSyncEntity,
  parseSchoolId,
  type SyncConflictRecord,
  type SyncEntity,
  type SyncOperation,
  type SyncOutboxRecord,
  type SyncOutboxStatus,
} from "../domain";
import { assertInsideRwTransaction } from "./scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import { logger } from "../lib/logger";

export interface EnqueueOutboxParams {
  opId: string;
  actor: Actor;
  entity: SyncEntity;
  entityId: string;
  classId?: number | undefined;
  operation: SyncOperation;
  baseVersion?: number | undefined;
  baseSnapshot?: Record<string, unknown> | undefined;
  payload: Record<string, unknown>;
  nowIso?: string | undefined;
}

export interface OutboxCounts {
  readonly pending: number;
  readonly inflight: number;
  readonly failed: number;
  readonly dead: number;
  readonly unresolvedConflicts: number;
}

function assertValidSchoolScope(scope: Scope): string {
  const res = parseSchoolId(scope.schoolId);
  if (!res.ok) {
    throw new AuthzError(
      { allow: false, reason: "অবৈধ schoolId পরিসর", code: "CROSS_SCHOOL" },
      "CROSS_SCHOOL",
    );
  }
  return res.value;
}

const localEnqueueListeners = new Set<(schoolId: string) => void>();
const bulkImportListeners = new Set<(schoolId: string) => void>();

/**
 * Subscribe to same-tab outbox enqueue events so the sync worker can push
 * immediately (live-chat speed) when online instead of waiting for the 30s poll.
 */
export function subscribeLocalOutboxEnqueued(
  cb: (schoolId: string) => void,
): () => void {
  localEnqueueListeners.add(cb);
  return () => {
    localEnqueueListeners.delete(cb);
  };
}

/**
 * Subscribe to bulk local imports/restores so the sync worker can automatically
 * backfill imported students/records to Supabase in the background.
 */
export function subscribeBulkLocalImport(
  cb: (schoolId: string) => void,
): () => void {
  bulkImportListeners.add(cb);
  return () => {
    bulkImportListeners.delete(cb);
  };
}

function emitSchoolListeners(
  set: ReadonlySet<(schoolId: string) => void>,
  schoolId: string,
): void {
  if (set.size === 0) return;
  const dispatch = () => {
    // Always run listener callbacks on a fresh macrotask detached from any
    // parent Dexie transaction/PSD zone. Using queueMicrotask kept
    // Dexie.currentTransaction active and threw SubTransactionError when a
    // listener opened a tx touching tables outside the parent tx (e.g.
    // backfillLocalToCloud touching syncConflicts during restoreBackup).
    setTimeout(() => {
      Dexie.ignoreTransaction(() => {
        for (const cb of set) {
          try {
            cb(schoolId);
          } catch {
            // never let a listener break a Dexie write
          }
        }
      });
    }, 0);
  };

  const currentTx = Dexie.currentTransaction;
  if (currentTx) {
    // Fire only after the enclosing transaction commits cleanly so aborted or
    // rolled-back writes never trigger background sync/backfill.
    currentTx.on("complete", dispatch);
  } else {
    dispatch();
  }
}

function notifyLocalOutboxEnqueued(schoolId: string): void {
  emitSchoolListeners(localEnqueueListeners, schoolId);
}

function notifyBulkLocalImport(schoolId: string): void {
  emitSchoolListeners(bulkImportListeners, schoolId);
}

function entityKey(entity: SyncEntity, entityId: string): string {
  // Serialize student profile mutations and marks mutations for the same row in one FIFO queue.
  const logicalGroup =
    entity === "student" || entity === "marks" ? "students" : entity;
  return `${logicalGroup}::${entityId}`;
}

/**
 * Enqueues an outbox record inside the SAME Dexie readwrite transaction as the
 * domain mutation. Idempotent on `opId` so replays never duplicate outbox rows.
 */
export async function enqueueOutboxInTx(
  params: EnqueueOutboxParams,
): Promise<SyncOutboxRecord | null> {
  assertInsideRwTransaction(`outbox.enqueue(${params.entity})`);
  if (!isRemoteSyncEntity(params.entity)) {
    if (params.entity === "batch_import") {
      notifyBulkLocalImport(params.actor.scope.schoolId);
    }
    logger.debug("outbox.skip_local_only_entity", {
      entity: params.entity,
      entityId: params.entityId,
    });
    return null;
  }
  const schoolId = assertValidSchoolScope(params.actor.scope);
  const existing = await db.syncOutbox.get(params.opId);
  if (existing) {
    if (existing.schoolId !== schoolId) {
      throw new AuthzError(
        {
          allow: false,
          reason: "অন্য বিদ্যালয়ের outbox opId ব্যবহার করা যাবে না",
          code: "CROSS_SCHOOL",
        },
        "CROSS_SCHOOL",
      );
    }
    return existing;
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const record: SyncOutboxRecord = {
    opId: params.opId,
    schoolId,
    actorId: params.actor.userId,
    entity: params.entity,
    entityId: params.entityId,
    classId: params.classId,
    operation: params.operation,
    baseVersion: params.baseVersion,
    baseSnapshot: params.baseSnapshot,
    payload: params.payload,
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await db.syncOutbox.put(record);
  notifyLocalOutboxEnqueued(schoolId);
  logger.info("sync.transition", {
    opId: record.opId,
    actorId: record.actorId,
    schoolId: record.schoolId,
    entity: record.entity,
    entityId: record.entityId,
    fromStatus: "none",
    toStatus: "pending",
    operation: record.operation,
  });
  return record;
}

export const outboxRepo = {
  /**
   * Recover items stuck in `inflight` after a browser reload or tab crash back to `pending`.
   */
  async recoverInflight(scope: Scope): Promise<number> {
    const schoolId = assertValidSchoolScope(scope);
    let recovered = 0;
    const nowIso = new Date().toISOString();
    await db.transaction("rw", [db.syncOutbox], async () => {
      const stuck = await db.syncOutbox
        .where("[schoolId+status]")
        .equals([schoolId, "inflight"])
        .toArray();
      if (stuck.length === 0) return;
      for (const item of stuck) {
        await db.syncOutbox.put({
          ...item,
          status: "pending",
          updatedAt: nowIso,
        });
        recovered += 1;
      }
    });
    if (recovered > 0) {
      logger.warn("sync.transition", {
        schoolId,
        fromStatus: "inflight",
        toStatus: "pending",
        operation: "recoverInflight",
        count: recovered,
      });
    }
    return recovered;
  },

  /**
   * Claims up to `concurrencyCap` due (`pending` / `failed` with `nextAttemptAt <= nowMs`)
   * outbox records while strictly enforcing FIFO ordering per `(entity, entityId)` key
   * and parallel execution across distinct entities.
   */
  async claimNextPerEntityBatch(
    scope: Scope,
    nowMs = Date.now(),
    concurrencyCap = 3,
    excludeOpIds?: ReadonlySet<string>,
    filter?: {
      readonly onlyOpIds?: ReadonlySet<string>;
      readonly onlyAuthorId?: string;
    },
  ): Promise<SyncOutboxRecord[]> {
    const schoolId = assertValidSchoolScope(scope);
    const cap = Math.max(1, Math.floor(concurrencyCap));
    let claimed: SyncOutboxRecord[] = [];

    await db.transaction("rw", [db.syncOutbox], async () => {
      const allForSchool = await db.syncOutbox
        .where("schoolId")
        .equals(schoolId)
        .toArray();

      // Any entity currently blocked by an inflight OR blocking head-of-line item
      // must keep FIFO order for subsequent ops on the same (entity, entityId).
      const activeOrHeadBlockedKeys = new Set<string>();
      for (const row of allForSchool) {
        if (row.status === "inflight" || row.status === "dead") {
          activeOrHeadBlockedKeys.add(entityKey(row.entity, row.entityId));
        }
      }

      const fifoCandidates = allForSchool
        .filter((r) => r.status === "pending" || r.status === "failed")
        .sort(
          (a, b) =>
            a.createdAt.localeCompare(b.createdAt) ||
            a.opId.localeCompare(b.opId),
        );

      // Strict FIFO per (entity, entityId): only the oldest unsent op per entity
      // key is eligible as head-of-line; later ops for the same record never leapfrog.
      const headOfLineCandidates: SyncOutboxRecord[] = [];
      const seenEntityKeys = new Set<string>();
      for (const item of fifoCandidates) {
        const key = entityKey(item.entity, item.entityId);
        if (seenEntityKeys.has(key) || activeOrHeadBlockedKeys.has(key)) {
          continue;
        }
        seenEntityKeys.add(key);
        headOfLineCandidates.push(item);
      }

      // Smart Queue dependency-aware priority ordering across distinct entities:
      // school -> class/gradingScale/user -> student -> attendance/fln/mtr -> audit/snapshot
      headOfLineCandidates.sort(compareOutboxPriority);

      const batch: SyncOutboxRecord[] = [];

      for (const item of headOfLineCandidates) {
        if (
          item.nextAttemptAt > nowMs ||
          excludeOpIds?.has(item.opId) ||
          (filter?.onlyOpIds && !filter.onlyOpIds.has(item.opId)) ||
          (filter?.onlyAuthorId && item.actorId !== filter.onlyAuthorId)
        ) {
          // Oldest item for this entity is cooling down, deferred, or awaiting admin selection;
          // later items for same entity strictly wait behind it.
          continue;
        }

        const updated: SyncOutboxRecord = {
          ...item,
          status: "inflight",
          updatedAt: new Date(nowMs).toISOString(),
        };
        await db.syncOutbox.put(updated);
        batch.push(updated);
        if (batch.length >= cap) break;
      }

      claimed = batch;
    });

    for (const row of claimed) {
      logger.debug("sync.transition", {
        opId: row.opId,
        actorId: row.actorId,
        schoolId: row.schoolId,
        entity: row.entity,
        entityId: row.entityId,
        fromStatus: "pending",
        toStatus: "inflight",
      });
    }
    return claimed;
  },

  async markSynced(
    scope: Scope,
    opId: string,
    nowMs = Date.now(),
  ): Promise<void> {
    const schoolId = assertValidSchoolScope(scope);
    let prevStatus: SyncOutboxStatus | undefined;
    let entityName: SyncEntity | undefined;
    let entityIdVal: string | undefined;
    await db.transaction("rw", [db.syncOutbox, db.meta], async () => {
      const existing = await db.syncOutbox.get(opId);
      if (existing) {
        if (existing.schoolId !== schoolId) {
          throw new AuthzError(
            {
              allow: false,
              reason: "অন্য বিদ্যালয়ের outbox রেকর্ড পরিবর্তন করা যাবে না",
              code: "CROSS_SCHOOL",
            },
            "CROSS_SCHOOL",
          );
        }
        prevStatus = existing.status;
        entityName = existing.entity;
        entityIdVal = existing.entityId;
        await db.syncOutbox.delete(opId);
      }
      await db.meta.put({
        key: `lastSyncedAt:${schoolId}`,
        value: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
      });
    });
    logger.info("sync.transition", {
      opId,
      schoolId,
      entity: entityName,
      entityId: entityIdVal,
      fromStatus: prevStatus ?? "inflight",
      toStatus: "synced",
    });
  },

  /**
   * Local-first outbox compaction: when a burst queue (>= minQueueSize pending ops)
   * contains multiple consecutive pending `upsert` operations for the same entity,
   * coalesce them into one latest upsert (preserving earliest baseVersion/baseSnapshot)
   * to eliminate redundant network round-trips.
   */
  async compactPendingOutbox(scope: Scope, minQueueSize = 10): Promise<number> {
    const schoolId = assertValidSchoolScope(scope);
    let compacted = 0;

    await db.transaction("rw", [db.syncOutbox], async () => {
      const allForSchool = await db.syncOutbox
        .where("schoolId")
        .equals(schoolId)
        .toArray();

      const pendingRows = allForSchool.filter(
        (r) => r.status === "pending" && r.attempts === 0,
      );
      if (pendingRows.length < minQueueSize) return;

      const blockedKeys = new Set<string>();
      for (const r of allForSchool) {
        if (
          r.status === "inflight" ||
          r.status === "dead" ||
          r.status === "failed"
        ) {
          blockedKeys.add(entityKey(r.entity, r.entityId));
        }
      }

      const byKey = new Map<string, SyncOutboxRecord[]>();
      for (const r of pendingRows) {
        const key = entityKey(r.entity, r.entityId);
        if (blockedKeys.has(key)) continue;
        const list = byKey.get(key);
        if (list) list.push(r);
        else byKey.set(key, [r]);
      }

      const toDelete: string[] = [];
      const toPut: SyncOutboxRecord[] = [];

      for (const group of byKey.values()) {
        if (group.length <= 1) continue;
        // Only coalesce pure upsert runs of the exact same entity type
        const firstEntity = group[0]!.entity;
        if (
          group.some(
            (r) => r.operation !== "upsert" || r.entity !== firstEntity,
          )
        ) {
          continue;
        }
        group.sort(
          (a, b) =>
            a.createdAt.localeCompare(b.createdAt) ||
            a.opId.localeCompare(b.opId),
        );
        const oldest = group[0]!;
        const latest = group[group.length - 1]!;
        const mergedPayload: Record<string, unknown> = {};
        for (const r of group) {
          Object.assign(mergedPayload, r.payload);
        }
        toPut.push({
          ...latest,
          baseVersion: oldest.baseVersion,
          baseSnapshot: oldest.baseSnapshot,
          payload: mergedPayload,
        });
        for (let i = 0; i < group.length - 1; i += 1) {
          toDelete.push(group[i]!.opId);
        }
      }

      if (toDelete.length > 0) {
        await db.syncOutbox.bulkDelete(toDelete);
        await db.syncOutbox.bulkPut(toPut);
        compacted = toDelete.length;
      }
    });

    if (compacted > 0) {
      logger.info("sync.transition", {
        schoolId,
        operation: "compactPendingOutbox",
        compacted,
      });
    }
    return compacted;
  },

  /**
   * Bulk-marks a wave of synced outbox operations in ONE IndexedDB transaction
   * and returns the set of entityIds that still have active pending/inflight/failed ops.
   */
  async markSyncedBatch(
    scope: Scope,
    opIds: readonly string[],
    nowMs = Date.now(),
  ): Promise<Set<string>> {
    const schoolId = assertValidSchoolScope(scope);
    const stillQueuedEntityIds = new Set<string>();
    if (opIds.length === 0) return stillQueuedEntityIds;

    const nowIso = new Date(nowMs).toISOString();
    const uniqueOpIds = Array.from(new Set(opIds));

    await db.transaction("rw", [db.syncOutbox, db.meta], async () => {
      const existingRows = await db.syncOutbox.bulkGet(uniqueOpIds);
      const validDeleteIds: string[] = [];
      for (const existing of existingRows) {
        if (!existing) continue;
        if (existing.schoolId !== schoolId) {
          throw new AuthzError(
            {
              allow: false,
              reason: "অন্য বিদ্যালয়ের outbox রেকর্ড পরিবর্তন করা যাবে না",
              code: "CROSS_SCHOOL",
            },
            "CROSS_SCHOOL",
          );
        }
        validDeleteIds.push(existing.opId);
      }

      if (validDeleteIds.length > 0) {
        await db.syncOutbox.bulkDelete(validDeleteIds);
      }

      await db.meta.put({
        key: `lastSyncedAt:${schoolId}`,
        value: nowIso,
        updatedAt: nowIso,
      });

      const remaining = await db.syncOutbox
        .where("schoolId")
        .equals(schoolId)
        .toArray();
      for (const row of remaining) {
        if (
          row.status === "pending" ||
          row.status === "inflight" ||
          row.status === "failed"
        ) {
          stillQueuedEntityIds.add(row.entityId);
        }
      }
    });

    return stillQueuedEntityIds;
  },

  async markFailedRetry(params: {
    scope: Scope;
    opId: string;
    attempts: number;
    nextAttemptAt: number;
    lastError: string;
    lastErrorCode?: string | undefined;
    nowMs?: number | undefined;
  }): Promise<SyncOutboxRecord | undefined> {
    const schoolId = assertValidSchoolScope(params.scope);
    const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
    let updated: SyncOutboxRecord | undefined;

    await db.transaction("rw", [db.syncOutbox], async () => {
      const existing = await db.syncOutbox.get(params.opId);
      if (!existing || existing.schoolId !== schoolId) return;
      updated = {
        ...existing,
        status: "failed",
        attempts: params.attempts,
        nextAttemptAt: params.nextAttemptAt,
        lastError: params.lastError,
        lastErrorCode: params.lastErrorCode,
        updatedAt: nowIso,
      };
      await db.syncOutbox.put(updated);
      logger.warn("sync.transition", {
        opId: updated.opId,
        schoolId: updated.schoolId,
        entity: updated.entity,
        entityId: updated.entityId,
        fromStatus: existing.status,
        toStatus: "failed",
        attempts: updated.attempts,
        errorCode: updated.lastErrorCode,
      });
    });
    return updated;
  },

  async markDead(params: {
    scope: Scope;
    opId: string;
    attempts: number;
    lastError: string;
    lastErrorCode?: string | undefined;
    nowMs?: number | undefined;
  }): Promise<SyncOutboxRecord | undefined> {
    const schoolId = assertValidSchoolScope(params.scope);
    const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
    let updated: SyncOutboxRecord | undefined;

    await db.transaction("rw", [db.syncOutbox], async () => {
      const existing = await db.syncOutbox.get(params.opId);
      if (!existing || existing.schoolId !== schoolId) return;
      updated = {
        ...existing,
        status: "dead",
        attempts: params.attempts,
        nextAttemptAt: 0,
        lastError: params.lastError,
        lastErrorCode: params.lastErrorCode,
        updatedAt: nowIso,
      };
      await db.syncOutbox.put(updated);
      logger.error("sync.transition", {
        opId: updated.opId,
        schoolId: updated.schoolId,
        entity: updated.entity,
        entityId: updated.entityId,
        fromStatus: existing.status,
        toStatus: "dead",
        attempts: updated.attempts,
        errorCode: updated.lastErrorCode,
      });
    });
    return updated;
  },

  async updatePayloadAndRequeue(params: {
    scope: Scope;
    opId: string;
    nextOpId?: string | undefined;
    payload: Record<string, unknown>;
    baseVersion?: number | undefined;
    status?: SyncOutboxStatus | undefined;
    nowMs?: number | undefined;
  }): Promise<SyncOutboxRecord | undefined> {
    const schoolId = assertValidSchoolScope(params.scope);
    const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
    let updated: SyncOutboxRecord | undefined;

    await db.transaction("rw", [db.syncOutbox], async () => {
      const existing = await db.syncOutbox.get(params.opId);
      if (!existing || existing.schoolId !== schoolId) return;
      const targetOpId = params.nextOpId || existing.opId;
      updated = {
        ...existing,
        opId: targetOpId,
        payload: params.payload,
        baseVersion:
          params.baseVersion !== undefined
            ? params.baseVersion
            : existing.baseVersion,
        status: params.status ?? "pending",
        attempts: 0,
        nextAttemptAt: 0,
        lastError: undefined,
        lastErrorCode: undefined,
        updatedAt: nowIso,
      };
      if (targetOpId !== existing.opId) {
        await db.syncOutbox.delete(existing.opId);
      }
      await db.syncOutbox.put(updated);
      logger.info("sync.transition", {
        opId: updated.opId,
        schoolId: updated.schoolId,
        entity: updated.entity,
        entityId: updated.entityId,
        fromStatus: existing.status,
        toStatus: updated.status,
        operation: "autoMergeRequeue",
      });
    });
    return updated;
  },

  async replayDeadItem(
    scope: Scope,
    opId: string,
    patchedPayload?: Record<string, unknown>,
  ): Promise<SyncOutboxRecord> {
    const schoolId = assertValidSchoolScope(scope);
    let updated!: SyncOutboxRecord;
    const nowIso = new Date().toISOString();

    await db.transaction("rw", [db.syncOutbox], async () => {
      const existing = await db.syncOutbox.get(opId);
      if (!existing || existing.schoolId !== schoolId) {
        throw new NotFoundError({
          code: "OUTBOX_ITEM_NOT_FOUND",
          userMessage: {
            bn: `আউটবক্স আইটেম পাওয়া যায়নি (${opId})`,
            en: `Outbox item "${opId}" not found`,
          },
          context: { opId },
        });
      }
      if (existing.status !== "dead" && existing.status !== "failed") {
        throw new ValidationError({
          code: "INVALID_OUTBOX_REPLAY_STATUS",
          userMessage: {
            bn: "শুধুমাত্র dead বা failed আইটেম রিপ্লে করা যায়",
            en: "Only dead or failed outbox items can be replayed",
          },
          context: { opId, status: existing.status },
        });
      }
      updated = {
        ...existing,
        payload: patchedPayload ?? existing.payload,
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        lastError: undefined,
        lastErrorCode: undefined,
        updatedAt: nowIso,
      };
      await db.syncOutbox.put(updated);
      logger.info("sync.transition", {
        opId: updated.opId,
        schoolId: updated.schoolId,
        entity: updated.entity,
        entityId: updated.entityId,
        fromStatus: existing.status,
        toStatus: "pending",
        operation: "replayDeadItem",
      });
    });

    return updated;
  },

  async resetFailedToDue(scope: Scope, nowMs = Date.now()): Promise<number> {
    const schoolId = assertValidSchoolScope(scope);
    let count = 0;
    const nowIso = new Date(nowMs).toISOString();
    await db.transaction("rw", [db.syncOutbox], async () => {
      const failedRows = await db.syncOutbox
        .where("[schoolId+status]")
        .equals([schoolId, "failed"])
        .toArray();
      for (const row of failedRows) {
        await db.syncOutbox.put({
          ...row,
          status: "pending",
          nextAttemptAt: 0,
          updatedAt: nowIso,
        });
        count += 1;
      }
    });
    if (count > 0) {
      logger.info("sync.transition", {
        schoolId,
        fromStatus: "failed",
        toStatus: "pending",
        operation: "resetFailedToDue",
        count,
      });
    }
    return count;
  },

  async list(
    scope: Scope,
    status?: SyncOutboxStatus,
  ): Promise<SyncOutboxRecord[]> {
    const schoolId = assertValidSchoolScope(scope);
    const rows = status
      ? await db.syncOutbox
          .where("[schoolId+status]")
          .equals([schoolId, status])
          .toArray()
      : await db.syncOutbox.where("schoolId").equals(schoolId).toArray();
    return rows.sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.opId.localeCompare(b.opId),
    );
  },

  async getCounts(scope: Scope): Promise<OutboxCounts> {
    const schoolId = assertValidSchoolScope(scope);
    const [outboxRows, unresolvedConflicts] = await Promise.all([
      db.syncOutbox.where("schoolId").equals(schoolId).toArray(),
      db.syncConflicts
        .where("[schoolId+status]")
        .equals([schoolId, "unresolved"])
        .count(),
    ]);

    let pending = 0;
    let inflight = 0;
    let failed = 0;
    let dead = 0;
    for (const r of outboxRows) {
      if (r.status === "pending") pending += 1;
      else if (r.status === "inflight") inflight += 1;
      else if (r.status === "failed") failed += 1;
      else if (r.status === "dead") dead += 1;
    }
    return { pending, inflight, failed, dead, unresolvedConflicts };
  },

  async recordConflicts(params: {
    scope: Scope;
    item: SyncOutboxRecord;
    conflicts: Array<{
      fieldPath: string;
      fieldLabelBn: string;
      localValue: unknown;
      remoteValue: unknown;
    }>;
    remoteRecord: Record<string, unknown>;
    serverVersion?: number | undefined;
    entityNameBn?: string | undefined;
    remoteAuthorBn?: string | undefined;
    remoteTimestamp?: string | undefined;
    nowMs?: number | undefined;
  }): Promise<SyncConflictRecord[]> {
    const schoolId = assertValidSchoolScope(params.scope);
    const nowIso = new Date(params.nowMs ?? Date.now()).toISOString();
    const created: SyncConflictRecord[] = [];

    await db.transaction("rw", [db.syncOutbox, db.syncConflicts], async () => {
      for (const c of params.conflicts) {
        const rec: SyncConflictRecord = {
          id: generateUuidV7(params.nowMs),
          schoolId,
          opId: params.item.opId,
          entity: params.item.entity,
          entityId: params.item.entityId,
          classId: params.item.classId,
          fieldPath: c.fieldPath,
          fieldLabelBn: c.fieldLabelBn,
          entityNameBn: params.entityNameBn ?? params.item.entityId,
          localValue: c.localValue,
          remoteValue: c.remoteValue,
          baseVersion: params.item.baseVersion,
          serverVersion: params.serverVersion,
          localAuthorId: params.item.actorId,
          remoteAuthorBn: params.remoteAuthorBn ?? "সার্ভার / সহকর্মী",
          localTimestamp: params.item.updatedAt,
          remoteTimestamp: params.remoteTimestamp ?? nowIso,
          localPayload: params.item.payload,
          remoteRecord: params.remoteRecord,
          status: "unresolved",
          createdAt: nowIso,
        };
        await db.syncConflicts.put(rec);
        created.push(rec);
      }

      const outboxRow = await db.syncOutbox.get(params.item.opId);
      if (outboxRow && outboxRow.schoolId === schoolId) {
        await db.syncOutbox.put({
          ...outboxRow,
          status: "dead",
          attempts: outboxRow.attempts + 1,
          lastError: `ডাটা দ্বন্দ্ব (${params.conflicts.map((x) => x.fieldLabelBn).join(", ")}) — ম্যানুয়াল সমাধান প্রয়োজন`,
          lastErrorCode: "VERSION_CONFLICT",
          updatedAt: nowIso,
        });
        logger.warn("sync.transition", {
          opId: outboxRow.opId,
          schoolId,
          entity: outboxRow.entity,
          entityId: outboxRow.entityId,
          fromStatus: outboxRow.status,
          toStatus: "dead",
          errorCode: "VERSION_CONFLICT",
          conflictCount: created.length,
        });
      }
    });

    return created;
  },

  async listConflicts(
    scope: Scope,
    onlyUnresolved = true,
  ): Promise<SyncConflictRecord[]> {
    const schoolId = assertValidSchoolScope(scope);
    const rows = onlyUnresolved
      ? await db.syncConflicts
          .where("[schoolId+status]")
          .equals([schoolId, "unresolved"])
          .toArray()
      : await db.syncConflicts.where("schoolId").equals(schoolId).toArray();
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  /**
   * Permanently removes selected outbox items for a school (used when an admin
   * rejects/discards erroneous pending changes during selective sync review).
   */
  async discardOutboxItems(
    scope: Scope,
    opIds: readonly string[],
  ): Promise<number> {
    const schoolId = assertValidSchoolScope(scope);
    if (opIds.length === 0) return 0;
    let removed = 0;
    await db.transaction("rw", [db.syncOutbox], async () => {
      for (const opId of opIds) {
        const existing = await db.syncOutbox.get(opId);
        if (!existing) continue;
        if (existing.schoolId !== schoolId) {
          throw new AuthzError(
            {
              allow: false,
              reason: "অন্য বিদ্যালয়ের outbox রেকর্ড বাতিল করা যাবে না",
              code: "CROSS_SCHOOL",
            },
            "CROSS_SCHOOL",
          );
        }
        await db.syncOutbox.delete(opId);
        removed += 1;
      }
    });
    return removed;
  },
};
