import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  CircuitBreaker,
  classifySyncError,
  computeReconnectDrainJitterMs,
  computeRetryDelayMs,
  parseRetryAfterMs,
  resolveSyncConflictPolicy,
  validateSyncConflictRecord,
  validateSyncOutboxRecord,
} from "./sync";
import { generateUuidV7 } from "./ids";

describe("src/domain/sync.ts pure domain rules", () => {
  it("classifies transient, permanent, and conflict errors accurately", () => {
    expect(classifySyncError({ isNetworkError: true }).category).toBe(
      "transient",
    );
    expect(classifySyncError({ name: "AbortError" }).category).toBe(
      "transient",
    );
    expect(classifySyncError({ status: 503 }).category).toBe("transient");
    const rateLimited = classifySyncError({
      status: 429,
      retryAfterHeader: "12",
    });
    expect(rateLimited.category).toBe("transient");
    expect(rateLimited.retryAfterMs).toBe(12_000);

    const validationErr = classifySyncError({ status: 400, message: "bad" });
    expect(validationErr.category).toBe("permanent");
    expect(validationErr.isAuthError).toBe(false);

    const authErr = classifySyncError({ status: 403 });
    expect(authErr.category).toBe("permanent");
    expect(authErr.isAuthError).toBe(true);

    expect(classifySyncError({ status: 409 }).category).toBe("conflict");
    expect(classifySyncError({ sqlState: "23505" }).category).toBe("conflict");
    const fkErr = classifySyncError({
      status: 409,
      sqlState: "23503",
      message:
        'insert or update on table "attendance" violates foreign key constraint',
    });
    expect(fkErr.category).toBe("permanent");
    expect(fkErr.code).toBe("SQL_23503");
  });

  it("parses Retry-After seconds and HTTP-date headers safely", () => {
    const now = Date.parse("2026-11-29T12:00:00.000Z");
    expect(parseRetryAfterMs("30", now)).toBe(30_000);
    expect(parseRetryAfterMs("Sun, 29 Nov 2026 12:00:45 GMT", now)).toBe(
      45_000,
    );
    expect(parseRetryAfterMs("invalid", now)).toBeUndefined();
  });

  it("computes exponential backoff with FULL jitter honoring Retry-After (property test)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.double({ min: 0, max: 0.9999, noNaN: true }),
        fc.integer({ min: 0, max: 60_000 }),
        (attempts, r, retryAfterMs) => {
          const baseDelayMs = 1_000;
          const maxDelayMs = 30_000;
          const delay = computeRetryDelayMs({
            attempts,
            retryAfterMs,
            config: { baseDelayMs, maxDelayMs },
            random: () => r,
          });
          const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** attempts);
          expect(delay).toBeGreaterThanOrEqual(retryAfterMs);
          expect(delay).toBeLessThanOrEqual(Math.max(cap, retryAfterMs));
        },
      ),
    );

    expect(computeReconnectDrainJitterMs(2_000, () => 0.5)).toBe(1_000);
  });

  it("transitions CircuitBreaker closed -> open -> half_open -> closed / re-open", () => {
    const cb = new CircuitBreaker({
      failureThreshold: 3,
      openDurationMs: 10_000,
    });
    expect(cb.getSnapshot(0).state).toBe("closed");
    expect(cb.canAttempt(0)).toBe(true);

    cb.recordFailure(100);
    cb.recordFailure(200);
    expect(cb.getSnapshot(200).state).toBe("closed");

    cb.recordFailure(300);
    const openSnap = cb.getSnapshot(300);
    expect(openSnap.state).toBe("open");
    expect(openSnap.nextProbeAtMs).toBe(10_300);
    expect(cb.canAttempt(5_000)).toBe(false);

    // Transitions to half_open once cooldown elapses; only 1 concurrent probe
    expect(cb.getSnapshot(10_300).state).toBe("half_open");
    expect(cb.canAttempt(10_300)).toBe(true);
    expect(cb.canAttempt(10_300)).toBe(false);

    // Failed probe re-opens immediately
    cb.recordFailure(10_400);
    expect(cb.getSnapshot(10_500).state).toBe("open");
    expect(cb.canAttempt(10_500)).toBe(false);

    // Succeeding probe closes circuit
    expect(cb.canAttempt(20_400)).toBe(true);
    cb.recordSuccess();
    expect(cb.getSnapshot(20_500).state).toBe("closed");
  });

  it("resolves ADR-003 conflicts: field-level auto-merge for disjoint marks, manual queue for same-cell divergence, safe LWW for school metadata", () => {
    // 1. Disjoint marks merge automatically
    const mergedMarks = resolveSyncConflictPolicy({
      entity: "marks",
      operation: "upsert",
      baseSnapshot: {
        marks: { বাংলা: 30, গণিত: 35 },
        termMarks: { term1: { বাংলা: 30, গণিত: 35 }, term2: {}, term3: {} },
      },
      localPayload: {
        marks: { বাংলা: 45, গণিত: 35 },
        termMarks: { term1: { বাংলা: 45, গণিত: 35 }, term2: {}, term3: {} },
      },
      remoteRecord: {
        marks: { বাংলা: 30, গণিত: 48 },
        termMarks: { term1: { বাংলা: 30, গণিত: 48 }, term2: {}, term3: {} },
      },
      localTimestamp: "2026-11-29T10:00:00.000Z",
      serverVersion: 4,
    });
    expect(mergedMarks.kind).toBe("auto_merged");
    if (mergedMarks.kind === "auto_merged") {
      expect(mergedMarks.mergedPayload.marks).toEqual({ বাংলা: 45, গণিত: 48 });
      expect(mergedMarks.serverVersion).toBe(4);
    }

    // 2. Same-cell marks divergence -> manual queue (never silently drop)
    const manualMarks = resolveSyncConflictPolicy({
      entity: "marks",
      operation: "upsert",
      baseSnapshot: {
        marks: { বাংলা: 30 },
        termMarks: { term1: { বাংলা: 30 }, term2: {}, term3: {} },
      },
      localPayload: {
        marks: { বাংলা: 44 },
        termMarks: { term1: { বাংলা: 44 }, term2: {}, term3: {} },
      },
      remoteRecord: {
        marks: { বাংলা: 48 },
        termMarks: { term1: { বাংলা: 48 }, term2: {}, term3: {} },
      },
      localTimestamp: "2026-11-29T10:00:00.000Z",
      serverVersion: 5,
    });
    expect(manualMarks.kind).toBe("manual");
    if (manualMarks.kind === "manual") {
      expect(manualMarks.conflicts.map((c) => c.fieldPath)).toContain(
        "marks.বাংলা",
      );
    }

    // 3. School text metadata uses LWW safely
    const lwwSchool = resolveSyncConflictPolicy({
      entity: "school",
      operation: "upsert",
      baseSnapshot: { name: "Old Name" },
      localPayload: { name: "Local Name" },
      remoteRecord: { name: "Remote Newer Name" },
      localTimestamp: "2026-11-29T10:00:00.000Z",
      remoteTimestamp: "2026-11-29T10:05:00.000Z",
      serverVersion: 2,
    });
    expect(lwwSchool.kind).toBe("lww_remote");
  });

  it("validates SyncOutboxRecord and SyncConflictRecord invariants", () => {
    const opId = generateUuidV7();
    expect(
      validateSyncOutboxRecord({
        opId,
        schoolId: "school-a",
        actorId: "u1",
        entity: "student",
        entityId: opId,
        operation: "upsert",
        payload: { name: "রহিম" },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: "2026-11-29T10:00:00.000Z",
        updatedAt: "2026-11-29T10:00:00.000Z",
      }).ok,
    ).toBe(true);

    expect(validateSyncOutboxRecord({ opId: "bad" }).ok).toBe(false);
    expect(
      validateSyncConflictRecord({
        id: opId,
        schoolId: "school-a",
        opId,
        entity: "marks",
        entityId: "s1",
        fieldPath: "marks.বাংলা",
        status: "unresolved",
        localPayload: {},
        remoteRecord: {},
      }).ok,
    ).toBe(true);
  });
});
