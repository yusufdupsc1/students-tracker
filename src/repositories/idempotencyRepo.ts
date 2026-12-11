import { db } from "../db/schema";
import { AuthzError, type Actor } from "../auth/policy";
import { ConflictError, generateUuidV7 } from "../domain";
import type { ProcessedOpRecord } from "../types";
import { hashAuditState } from "./auditRepo";
import { assertInsideRwTransaction } from "./scopedRepo";

export const DEFAULT_OP_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export async function pruneExpiredProcessedOps(
  nowMs = Date.now(),
): Promise<number> {
  return db.processedOps.where("expiresAt").belowOrEqual(nowMs).delete();
}

export async function getIdempotentReplayIfExists<T>(params: {
  opId?: string | undefined;
  actor: Actor;
  operation: string;
  payload: unknown;
}): Promise<T | undefined> {
  const resolvedOpId = params.opId?.trim();
  if (!resolvedOpId) return undefined;
  const existing = await db.processedOps.get(resolvedOpId);
  if (!existing) return undefined;
  if (existing.schoolId !== params.actor.scope.schoolId) {
    throw new AuthzError(
      {
        allow: false,
        reason: "অন্য বিদ্যালয়ের opId ব্যবহার করা যাবে না",
        code: "CROSS_SCHOOL",
      },
      "CROSS_SCHOOL",
    );
  }
  const payloadHash = hashAuditState(params.payload);
  if (
    existing.operation !== params.operation ||
    existing.payloadHash !== payloadHash
  ) {
    throw new ConflictError({
      resourceType: `op:${params.operation}`,
      resourceId: resolvedOpId,
      expectedVersion: 1,
      actualVersion: 1,
      message: `opId "${resolvedOpId}" ইতিমধ্যেই ভিন্ন অপারেশন বা ডেটার জন্য ব্যবহৃত হয়েছে`,
    });
  }
  return JSON.parse(existing.resultJson) as T;
}

/**
 * Executes a service mutation inside an active read-write Dexie transaction
 * with exact-once (`opId`) idempotency backed by `db.processedOps`.
 *
 * Replay of an already-committed, unexpired `opId` returns the exact original
 * result without re-executing writes, bumping OCC versions, or writing audit duplicates.
 */
export async function runIdempotentInTx<T>(params: {
  opId?: string | undefined;
  actor: Actor;
  operation: string;
  payload: unknown;
  ttlMs?: number | undefined;
  nowMs?: number | undefined;
  fn: (ctx: { opId: string }) => Promise<T>;
}): Promise<{ result: T; replayed: boolean; opId: string }> {
  const {
    actor,
    operation,
    payload,
    ttlMs = DEFAULT_OP_TTL_MS,
    nowMs = Date.now(),
    fn,
  } = params;
  assertInsideRwTransaction(`processedOps.${operation}`);

  const resolvedOpId = params.opId?.trim() || generateUuidV7(nowMs);
  const payloadHash = hashAuditState(payload);

  // Opportunistically clean expired TTL entries inside tx.
  await db.processedOps.where("expiresAt").belowOrEqual(nowMs).delete();

  const existing = await db.processedOps.get(resolvedOpId);
  if (existing) {
    if (existing.schoolId !== actor.scope.schoolId) {
      throw new AuthzError(
        {
          allow: false,
          reason: "অন্য বিদ্যালয়ের opId ব্যবহার করা যাবে না",
          code: "CROSS_SCHOOL",
        },
        "CROSS_SCHOOL",
      );
    }
    if (
      existing.operation !== operation ||
      existing.payloadHash !== payloadHash
    ) {
      throw new ConflictError({
        resourceType: `op:${operation}`,
        resourceId: resolvedOpId,
        expectedVersion: 1,
        actualVersion: 1,
        message: `opId "${resolvedOpId}" ইতিমধ্যেই ভিন্ন অপারেশন বা ডেটার জন্য ব্যবহৃত হয়েছে`,
      });
    }
    const parsed = JSON.parse(existing.resultJson) as T;
    return { result: parsed, replayed: true, opId: resolvedOpId };
  }

  const result = await fn({ opId: resolvedOpId });
  const record: ProcessedOpRecord = {
    opId: resolvedOpId,
    schoolId: actor.scope.schoolId,
    actorId: actor.userId,
    operation,
    payloadHash,
    resultJson: JSON.stringify(result === undefined ? null : result),
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: nowMs + ttlMs,
  };
  await db.processedOps.put(record);
  return { result, replayed: false, opId: resolvedOpId };
}
