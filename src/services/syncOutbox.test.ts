import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/schema";
import { deriveActorFromVerifiedUser, type Actor } from "../auth/policy";
import {
  ConflictError,
  generateUuidV7,
  type SyncOutboxRecord,
} from "../domain";
import { SCHOOL_ID } from "../lib/schoolScope";
import { getFLSkills } from "../lib/flnSkills";
import {
  enqueueOutboxInTx,
  outboxRepo,
  subscribeBulkLocalImport,
} from "../repositories/outboxRepo";
import {
  createSupabaseHttpTransport,
  normalizeServerRecord,
  type SyncTransport,
} from "../repositories/supabaseSyncGateway";
import { resetTestDb } from "../test/dbHelper";
import type { ClassConfig, Student } from "../types";
import {
  createSyncCoordinator,
  saveFlnPhaseBatch,
  saveFlnRubric,
  saveMarks,
  saveSchoolProfile,
  saveStudent,
  takeAttendance,
} from "./index";

function mustActor(
  overrides: Partial<Parameters<typeof deriveActorFromVerifiedUser>[0]> = {},
): Actor {
  const actor = deriveActorFromVerifiedUser({
    id: "admin-sync-1",
    role: "admin",
    approved: true,
    schoolId: SCHOOL_ID,
    ...overrides,
  });
  if (!actor) throw new Error("Expected verified actor");
  return actor;
}

const TEST_CLASS: ClassConfig = {
  schoolId: SCHOOL_ID,
  id: 1,
  name: "প্রথম",
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 100 },
    { id: "math", name: "গণিত", fullMarks: 100 },
  ],
};

function makeStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: generateUuidV7(),
    schoolId: SCHOOL_ID,
    classId: 1,
    roll: 1,
    name: "তানভীর আহমেদ",
    gender: "male",
    guardian: "করিম আহমেদ",
    village: "বেজখণ্ড",
    marks: {},
    termMarks: { term1: {}, term2: {}, term3: {} },
    ...overrides,
  };
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("Transactional Outbox Sync & Fault Injection", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes syncOutbox atomically inside service transactions and rolls back cleanly on failure", async () => {
    const admin = mustActor();
    await db.classes.put(TEST_CLASS);

    const s1 = makeStudent({ roll: 1 });
    const opSave = generateUuidV7();
    const saved = await saveStudent(admin, s1, { opId: opSave });

    const outboxAfterSave = await db.syncOutbox.toArray();
    expect(outboxAfterSave).toHaveLength(1);
    expect(outboxAfterSave[0]?.opId).toBe(opSave);
    expect(outboxAfterSave[0]?.entity).toBe("student");
    expect(outboxAfterSave[0]?.entityId).toBe(saved.id);
    expect(outboxAfterSave[0]?.status).toBe("pending");

    await saveMarks(admin, {
      studentId: saved.id,
      classConfig: TEST_CLASS,
      term: "term1",
      rawMarks: { বাংলা: "85" },
      expectedVersion: saved.version,
    });
    await takeAttendance(admin, {
      classId: 1,
      date: "2026-01-10",
      statuses: { [saved.id]: "present" },
    });
    const firstBanglaSkill = getFLSkills("bangla")[0];
    if (!firstBanglaSkill) throw new Error("Expected bangla FLN skill");
    await saveFlnRubric(admin, {
      student: saved,
      phase: "baseline",
      subject: "bangla",
      rawScores: { [firstBanglaSkill.key]: "2" },
    });

    const allOutbox = await db.syncOutbox.toArray();
    expect(allOutbox.map((r) => r.entity).sort()).toEqual([
      "attendance",
      "fln",
      "marks",
      "student",
    ]);

    // Fault injection inside transaction -> ZERO new outbox rows persisted
    const countBeforeFail = allOutbox.length;
    await expect(
      saveMarks(admin, {
        studentId: saved.id,
        classConfig: TEST_CLASS,
        term: "term1",
        rawMarks: { বাংলা: "99" },
        expectedVersion: 999, // triggers ConflictError inside tx
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await db.syncOutbox.count()).toBe(countBeforeFail);
  });

  it("enforces per-entity FIFO ordering while draining independent entities in parallel up to concurrencyCap", async () => {
    const admin = mustActor();
    const now = Date.now();
    const opA1 = generateUuidV7(now);
    const opA2 = generateUuidV7(now + 10);
    const opB1 = generateUuidV7(now + 20);
    const opC1 = generateUuidV7(now + 30);

    await db.syncOutbox.bulkPut([
      {
        opId: opA1,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "student",
        entityId: "entity-A",
        operation: "upsert",
        payload: { id: "entity-A", step: 1 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
      },
      {
        opId: opA2,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "student",
        entityId: "entity-A",
        operation: "upsert",
        payload: { id: "entity-A", step: 2 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 10).toISOString(),
        updatedAt: new Date(now + 10).toISOString(),
      },
      {
        opId: opB1,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "student",
        entityId: "entity-B",
        operation: "upsert",
        payload: { id: "entity-B", step: 1 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 20).toISOString(),
        updatedAt: new Date(now + 20).toISOString(),
      },
      {
        opId: opC1,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "student",
        entityId: "entity-C",
        operation: "upsert",
        payload: { id: "entity-C", step: 1 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 30).toISOString(),
        updatedAt: new Date(now + 30).toISOString(),
      },
    ]);

    let activeCount = 0;
    let peakActive = 0;
    const pushedOrder: string[] = [];

    const transport: SyncTransport = {
      push: async (item) => {
        activeCount += 1;
        peakActive = Math.max(peakActive, activeCount);
        await new Promise((r) => setTimeout(r, 15));
        activeCount -= 1;
        pushedOrder.push(item.opId);
        // Verify opA2 NEVER starts before opA1 finished
        if (item.opId === opA2) {
          expect(pushedOrder).toContain(opA1);
        }
        return { applied: true, serverVersion: 1 };
      },
      fetchEntity: async () => ({ found: false }),
    };

    const coordinator = createSyncCoordinator({
      transport,
      concurrencyCap: 2,
      isOnline: () => true,
    });

    const summary = await coordinator.drainOnce(admin);
    expect(summary.status).toBe("completed");
    expect(summary.synced).toBe(4);
    expect(peakActive).toBeLessThanOrEqual(2);
    expect(pushedOrder.indexOf(opA1)).toBeLessThan(pushedOrder.indexOf(opA2));
    expect(await db.syncOutbox.count()).toBe(0);

    // Verify head-of-line blocking when opA1 fails transiently: opA2 remains untouched pending!
    const hOp1 = generateUuidV7(now + 100);
    const hOp2 = generateUuidV7(now + 110);
    const hOpOther = generateUuidV7(now + 120);
    await db.syncOutbox.bulkPut([
      {
        opId: hOp1,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "marks",
        entityId: "st-blocked",
        operation: "upsert",
        payload: { id: "st-blocked", m: 1 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 100).toISOString(),
        updatedAt: new Date(now + 100).toISOString(),
      },
      {
        opId: hOp2,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "marks",
        entityId: "st-blocked",
        operation: "upsert",
        payload: { id: "st-blocked", m: 2 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 110).toISOString(),
        updatedAt: new Date(now + 110).toISOString(),
      },
      {
        opId: hOpOther,
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "marks",
        entityId: "st-free",
        operation: "upsert",
        payload: { id: "st-free", m: 3 },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(now + 120).toISOString(),
        updatedAt: new Date(now + 120).toISOString(),
      },
    ]);

    const seenDuringBlock: string[] = [];
    const blockTransport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          p_op_id?: string;
        };
        if (body.p_op_id) seenDuringBlock.push(body.p_op_id);
        if (body.p_op_id === hOp1) {
          return jsonResponse({ message: "upstream 503" }, 503);
        }
        return jsonResponse({ applied: true, serverVersion: 1 }, 200);
      },
    });

    let fakeNow = now + 200;
    const blockedCoord = createSyncCoordinator({
      transport: blockTransport,
      concurrencyCap: 3,
      nowMs: () => fakeNow,
      random: () => 0.5,
      retryPolicy: { baseDelayMs: 5000, maxAttempts: 5 },
      isOnline: () => true,
    });

    await blockedCoord.drainOnce(admin);
    expect(seenDuringBlock).toContain(hOp1);
    expect(seenDuringBlock).toContain(hOpOther);
    expect(seenDuringBlock).not.toContain(hOp2); // strictly blocked behind failed hOp1!
    expect((await db.syncOutbox.get(hOp2))?.status).toBe("pending");
    expect(await db.syncOutbox.get(hOpOther)).toBeUndefined();
    fakeNow += 1;
  });

  it("recovers interrupted inflight items on restart without data loss", async () => {
    const admin = mustActor();
    const opId = generateUuidV7();
    await db.syncOutbox.put({
      opId,
      schoolId: SCHOOL_ID,
      actorId: admin.userId,
      entity: "student",
      entityId: "crashed-s1",
      operation: "upsert",
      payload: { id: "crashed-s1", name: "পুনরুদ্ধার" },
      status: "inflight",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const delivered: string[] = [];
    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          p_op_id?: string;
        };
        if (body.p_op_id) delivered.push(body.p_op_id);
        return jsonResponse({ applied: true }, 200);
      },
    });

    const coordinator = createSyncCoordinator({
      transport,
      isOnline: () => true,
    });

    const res = await coordinator.drainOnce(admin);
    expect(res.recoveredInflight).toBe(1);
    expect(res.synced).toBe(1);
    expect(delivered).toEqual([opId]);
    expect(await db.syncOutbox.count()).toBe(0);
  });

  it("fails fast to dead-letter on 4xx permanent errors without retrying or tripping circuit breaker, and supports export + replay", async () => {
    const admin = mustActor();
    const opBad = generateUuidV7();
    await db.syncOutbox.put({
      opId: opBad,
      schoolId: SCHOOL_ID,
      actorId: admin.userId,
      entity: "student",
      entityId: "bad-s1",
      operation: "upsert",
      payload: { id: "bad-s1", roll: -1 },
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    let pushCalls = 0;
    let fixPayloadOnServer = false;
    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      fetchImpl: async (_url, init) => {
        pushCalls += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          p_payload?: { roll?: number };
        };
        if (!fixPayloadOnServer || (body.p_payload?.roll ?? -1) < 1) {
          return jsonResponse(
            { message: "invalid input syntax", code: "22P02" },
            400,
          );
        }
        return jsonResponse({ applied: true }, 200);
      },
    });

    const coord = createSyncCoordinator({
      transport,
      isOnline: () => true,
      circuitBreakerConfig: { failureThreshold: 2 },
    });

    const firstDrain = await coord.drainOnce(admin);
    expect(firstDrain.deadLettered).toBe(1);
    expect(firstDrain.circuit.state).toBe("closed"); // 4xx never trips circuit breaker!
    expect(pushCalls).toBe(1);

    // Subsequent drain must NOT retry dead-letter poison message
    const secondDrain = await coord.drainOnce(admin);
    expect(secondDrain.attempted).toBe(0);
    expect(pushCalls).toBe(1);

    // Export dead-letter JSON
    const exported = JSON.parse(await coord.exportDeadLetterJson(admin)) as {
      count: number;
      items: SyncOutboxRecord[];
    };
    expect(exported.count).toBe(1);
    expect(exported.items[0]?.opId).toBe(opBad);

    // Repair payload & replay
    fixPayloadOnServer = true;
    await coord.replayDeadItem(admin, opBad, { id: "bad-s1", roll: 7 });
    const thirdDrain = await coord.drainOnce(admin);
    expect(thirdDrain.synced).toBe(1);
    expect(await db.syncOutbox.count()).toBe(0);
  });

  it("handles hung timeouts via AbortController, honors 429 Retry-After, and bounds max attempts cleanly", async () => {
    const admin = mustActor();
    const opHang = generateUuidV7();
    await db.syncOutbox.put({
      opId: opHang,
      schoolId: SCHOOL_ID,
      actorId: admin.userId,
      entity: "student",
      entityId: "hang-1",
      operation: "upsert",
      payload: { id: "hang-1" },
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    let mode: "hang" | "429" | "500" = "hang";
    let abortObserved = false;
    let clock = 100_000;

    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      defaultTimeoutMs: 60,
      fetchImpl: (_url, init) =>
        new Promise<Response>((resolve, reject) => {
          if (mode === "hang") {
            init?.signal?.addEventListener(
              "abort",
              () => {
                abortObserved = true;
                const err = new Error("Aborted");
                err.name = "AbortError";
                reject(err);
              },
              { once: true },
            );
            return;
          }
          if (mode === "429") {
            resolve(
              jsonResponse({ message: "rate limited" }, 429, {
                "Retry-After": "12",
              }),
            );
            return;
          }
          resolve(jsonResponse({ message: "server error" }, 500));
        }),
    });

    const coord = createSyncCoordinator({
      transport,
      timeoutMs: 60,
      nowMs: () => clock,
      random: () => 0,
      retryPolicy: { baseDelayMs: 500, maxDelayMs: 10_000, maxAttempts: 3 },
      circuitBreakerConfig: { failureThreshold: 10 },
      isOnline: () => true,
    });

    // Attempt 1: hung fetch aborted via AbortController
    const r1 = await coord.drainOnce(admin);
    expect(abortObserved).toBe(true);
    expect(r1.retried).toBe(1);

    // Attempt 2: 429 with Retry-After: 12 -> nextAttemptAt >= clock + 12_000
    mode = "429";
    await coord.drainOnce(admin, { ignoreBackoff: true });
    const rowAfter429 = await db.syncOutbox.get(opHang);
    expect(rowAfter429?.attempts).toBe(2);
    expect(rowAfter429?.nextAttemptAt).toBeGreaterThanOrEqual(clock + 12_000);

    // Attempt 3: before cooldown expires, drain skips it cleanly
    const skipped = await coord.drainOnce(admin);
    expect(skipped.attempted).toBe(0);

    // Advance past Retry-After, 3rd failure hits maxAttempts=3 -> moves to dead-letter (no infinite loop!)
    clock += 15_000;
    mode = "500";
    const r3 = await coord.drainOnce(admin);
    expect(r3.deadLettered).toBe(1);
    const deadRow = await db.syncOutbox.get(opHang);
    expect(deadRow?.status).toBe("dead");
    expect(deadRow?.lastErrorCode).toBe("MAX_ATTEMPTS_EXCEEDED");
    expect((await coord.drainOnce(admin)).attempted).toBe(0);
  });

  it("opens circuit breaker after threshold consecutive transient failures, half-open probes once, and closes on recovery", async () => {
    const admin = mustActor();
    for (let i = 0; i < 4; i++) {
      await db.syncOutbox.put({
        opId: generateUuidV7(1000 + i),
        schoolId: SCHOOL_ID,
        actorId: admin.userId,
        entity: "student",
        entityId: `cb-${i}`,
        operation: "upsert",
        payload: { id: `cb-${i}` },
        status: "pending",
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: new Date(1000 + i).toISOString(),
        updatedAt: new Date(1000 + i).toISOString(),
      });
    }

    let serverHealthy = false;
    let fetchHits = 0;
    let clock = 50_000;

    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      fetchImpl: async () => {
        fetchHits += 1;
        if (!serverHealthy) {
          return jsonResponse({ message: "502 bad gateway" }, 502);
        }
        return jsonResponse({ applied: true }, 200);
      },
    });

    const coord = createSyncCoordinator({
      transport,
      concurrencyCap: 1,
      maxBatchesPerDrain: 10,
      nowMs: () => clock,
      random: () => 0,
      retryPolicy: { baseDelayMs: 10, maxAttempts: 10 },
      circuitBreakerConfig: { failureThreshold: 2, openDurationMs: 5000 },
      isOnline: () => true,
    });

    const d1 = await coord.drainOnce(admin);
    expect(d1.status).toBe("circuit_open");
    expect(d1.attempted).toBe(2); // stopped right after threshold=2!
    expect(coord.getState().circuit.state).toBe("open");

    const hitsBeforeOpenSkip = fetchHits;
    const d2 = await coord.drainOnce(admin);
    expect(d2.status).toBe("circuit_open");
    expect(fetchHits).toBe(hitsBeforeOpenSkip); // zero network calls while open

    // Advance past cooldown -> half_open allows single probe -> recovers & drains remaining
    clock += 6000;
    serverHealthy = true;
    const d3 = await coord.drainOnce(admin, { ignoreBackoff: true });
    expect(d3.status).toBe("completed");
    expect(coord.getState().circuit.state).toBe("closed");
    expect(await db.syncOutbox.count()).toBe(0);
  });

  it("achieves eventual consistency with zero duplicates or data loss under randomized chaos faults", async () => {
    const admin = mustActor();
    await db.classes.put(TEST_CLASS);

    // Enqueue 8 real mutations across entities
    for (let i = 1; i <= 4; i++) {
      await saveStudent(admin, makeStudent({ roll: i, name: `শিক্ষার্থী ${i}` }));
    }
    const students = await db.students.toArray();
    for (const st of students) {
      await saveMarks(admin, {
        studentId: st.id,
        classConfig: TEST_CLASS,
        term: "term1",
        rawMarks: { বাংলা: String(60 + st.roll), গণিত: String(70 + st.roll) },
        expectedVersion: st.version,
      });
    }

    const expectedOutbox = await db.syncOutbox.toArray();
    const expectedOpIds = new Set(expectedOutbox.map((o) => o.opId));

    // Stateful simulated Supabase server storing applied opIds + records by table/id
    const processedOpIds = new Set<string>();
    const appliedLog: Array<{
      opId: string;
      entity: string;
      entityId: string;
    }> = [];
    const serverRecords = new Map<string, Record<string, unknown>>();
    let callIdx = 0;
    let chaosActive = true;
    let clock = 200_000;

    const chaosTransport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      defaultTimeoutMs: 50,
      fetchImpl: async (url, init) => {
        if (String(url).includes("apply_sync_batch")) {
          return jsonResponse({ code: "PGRST202", message: "not found" }, 404);
        }
        callIdx += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          p_op_id: string;
          p_entity: string;
          p_entity_id: string;
          p_payload: Record<string, unknown>;
        };

        if (chaosActive) {
          const fault = callIdx % 5;
          if (fault === 1) {
            throw new TypeError("Failed to fetch"); // network failure
          }
          if (fault === 2) {
            return jsonResponse({ message: "429 throttle" }, 429, {
              "Retry-After": "1",
            });
          }
          if (fault === 3) {
            // Apply on server BEFORE dropping response with 502 (duplicate delivery hazard!)
            if (!processedOpIds.has(body.p_op_id)) {
              processedOpIds.add(body.p_op_id);
              appliedLog.push({
                opId: body.p_op_id,
                entity: body.p_entity,
                entityId: body.p_entity_id,
              });
              serverRecords.set(body.p_entity_id, body.p_payload);
            }
            return jsonResponse({ message: "gateway timeout 502" }, 502);
          }
        }

        // Normal or idempotent replay response
        if (!processedOpIds.has(body.p_op_id)) {
          processedOpIds.add(body.p_op_id);
          appliedLog.push({
            opId: body.p_op_id,
            entity: body.p_entity,
            entityId: body.p_entity_id,
          });
          serverRecords.set(body.p_entity_id, body.p_payload);
        }
        return jsonResponse({ applied: true, idempotent: true }, 200);
      },
    });

    const coord = createSyncCoordinator({
      transport: chaosTransport,
      concurrencyCap: 3,
      nowMs: () => clock,
      random: () => 0.25,
      retryPolicy: { baseDelayMs: 500, maxDelayMs: 5000, maxAttempts: 10 },
      circuitBreakerConfig: { failureThreshold: 4, openDurationMs: 2000 },
      isOnline: () => true,
    });

    // Run chaotic cycles
    for (let cycle = 0; cycle < 4; cycle++) {
      await coord.drainOnce(admin);
      clock += 3000;
    }

    // Heal network & drain to completion
    chaosActive = false;
    clock += 10_000;
    await coord.drainOnce(admin, { ignoreBackoff: true, forceProbe: true });

    expect(await db.syncOutbox.count()).toBe(0);
    expect(processedOpIds.size).toBe(expectedOpIds.size);
    // Strict exact-once application on server (zero duplicate mutations!)
    expect(appliedLog).toHaveLength(expectedOpIds.size);
    for (const s of students) {
      const remote = serverRecords.get(s.id);
      expect(remote).toBeDefined();
      const termMarks = remote?.termMarks as { term1?: Record<string, number> };
      expect(termMarks?.term1?.["বাংলা"]).toBe(60 + s.roll);
      expect(termMarks?.term1?.["গণিত"]).toBe(70 + s.roll);
    }
  });

  it("applies ADR-003 conflict policies: auto-merges disjoint marks, uses LWW for school metadata, and queues overlapping academic edits without loss", async () => {
    const admin = mustActor();
    await db.classes.put(TEST_CLASS);

    // 1. Auto-merge disjoint marks (local edits math=88, server already has bangla=92 from base=empty)
    const sMerge = await saveStudent(admin, makeStudent({ roll: 10 }));
    const initialOutboxItem = (await db.syncOutbox.toArray())[0];
    if (!initialOutboxItem) throw new Error("Expected initial outbox item");
    await outboxRepo.markSynced(admin.scope, initialOutboxItem.opId);

    const savedMerge = await saveMarks(admin, {
      studentId: sMerge.id,
      classConfig: TEST_CLASS,
      term: "term1",
      rawMarks: { গণিত: "88" },
      expectedVersion: sMerge.version,
    });

    let serverState: Record<string, unknown> = {
      id: sMerge.id,
      classId: 1,
      roll: 10,
      name: sMerge.name,
      marks: { বাংলা: 92 },
      termMarks: { term1: { বাংলা: 92 }, term2: {}, term3: {} },
      version: 5,
      updatedAt: new Date(Date.now() - 1000).toISOString(),
    };
    let conflictThrownOnce = false;

    const mergeTransport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon",
      getAccessToken: () => "test-jwt",
      fetchImpl: async (url, init) => {
        if (String(url).includes("/rpc/")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as {
            p_base_version?: number;
            p_payload: Record<string, unknown>;
          };
          if (!conflictThrownOnce && body.p_base_version !== 5) {
            conflictThrownOnce = true;
            return jsonResponse(
              {
                message: "VERSION_CONFLICT",
                details: "VERSION_CONFLICT",
                serverVersion: 5,
                serverRecord: serverState,
              },
              409,
            );
          }
          serverState = body.p_payload;
          return jsonResponse({ applied: true, serverVersion: 6 }, 200);
        }
        return jsonResponse([serverState], 200);
      },
    });

    const mergeCoord = createSyncCoordinator({
      transport: mergeTransport,
      isOnline: () => true,
    });

    const mergeDrain = await mergeCoord.drainOnce(admin);
    expect(mergeDrain.autoMerged).toBe(1);
    expect(mergeDrain.synced).toBe(1);
    const mergedMarks = (
      serverState.termMarks as { term1: Record<string, number> }
    ).term1;
    expect(mergedMarks).toEqual({ বাংলা: 92, গণিত: 88 });
    expect(savedMerge.id).toBe(sMerge.id);

    // 2. School metadata LWW remote wins cleanly
    const savedSchool = await saveSchoolProfile(admin, {
      id: SCHOOL_ID,
      name: "পুরোনো নাম",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    const newerIso = new Date(Date.now() + 60_000).toISOString();
    const lwwCoord = createSyncCoordinator({
      transport: {
        push: async () => {
          const { SyncTransportError } =
            await import("../repositories/supabaseSyncGateway");
          throw new SyncTransportError("VERSION_CONFLICT", {
            status: 409,
            code: "VERSION_CONFLICT",
            serverVersion: 9,
            serverRecord: {
              ...savedSchool,
              name: "নতুন সার্ভার নাম",
              version: 9,
              updatedAt: newerIso,
            },
          });
        },
        fetchEntity: async () => ({ found: false }),
      },
      isOnline: () => true,
    });

    const lwwDrain = await lwwCoord.drainOnce(admin);
    expect(lwwDrain.synced).toBe(1);
    expect((await db.school.get(SCHOOL_ID))?.name).toBe("নতুন সার্ভার নাম");

    // 3. Same-cell academic divergence -> queued to manual syncConflicts, never dropped!
    await db.syncOutbox.clear();
    const conflictOp = generateUuidV7();
    await db.syncOutbox.put({
      opId: conflictOp,
      schoolId: SCHOOL_ID,
      actorId: admin.userId,
      entity: "marks",
      entityId: sMerge.id,
      classId: 1,
      operation: "upsert",
      baseVersion: 5,
      baseSnapshot: {
        marks: { বাংলা: 70 },
        termMarks: { term1: { বাংলা: 70 }, term2: {}, term3: {} },
      },
      payload: {
        id: sMerge.id,
        classId: 1,
        roll: 10,
        name: sMerge.name,
        marks: { বাংলা: 85 },
        termMarks: { term1: { বাংলা: 85 }, term2: {}, term3: {} },
      },
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const manualCoord = createSyncCoordinator({
      transport: {
        push: async () => {
          const { SyncTransportError } =
            await import("../repositories/supabaseSyncGateway");
          throw new SyncTransportError("VERSION_CONFLICT", {
            status: 409,
            code: "VERSION_CONFLICT",
            serverVersion: 7,
            serverRecord: {
              id: sMerge.id,
              classId: 1,
              roll: 10,
              name: sMerge.name,
              marks: { বাংলা: 79 },
              termMarks: { term1: { বাংলা: 79 }, term2: {}, term3: {} },
              version: 7,
              updatedAt: new Date().toISOString(),
            },
          });
        },
        fetchEntity: async () => ({ found: false }),
      },
      isOnline: () => true,
    });

    const cDrain = await manualCoord.drainOnce(admin);
    expect(cDrain.conflictsQueued).toBe(1);
    const conflicts = await manualCoord.listConflicts(admin);
    expect(conflicts.map((c) => c.fieldPath).sort()).toEqual([
      "marks.বাংলা",
      "termMarks.term1.বাংলা",
    ]);
    expect(
      conflicts.every((c) => c.localValue === 85 && c.remoteValue === 79),
    ).toBe(true);

    // Resolve choosing local -> fresh pending outbox op against serverVersion=7 is enqueued
    const firstConflict = conflicts[0];
    if (!firstConflict) throw new Error("Expected conflict item");
    await manualCoord.resolveConflict(admin, firstConflict.id, "local");
    expect(await manualCoord.listConflicts(admin)).toHaveLength(0);
    const queued = await db.syncOutbox.toArray();
    expect(queued).toHaveLength(1);
    expect(queued[0]?.baseVersion).toBe(7);
    expect((queued[0]?.payload.marks as Record<string, number>)["বাংলা"]).toBe(
      85,
    );
  });

  it("refuses anonymous Bearer fallback when requireAccessToken is true", async () => {
    const fetchSpy = vi.fn();
    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      requireAccessToken: true,
      getAccessToken: () => undefined,
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    const controller = new AbortController();
    await expect(
      transport.push(
        {
          opId: generateUuidV7(),
          schoolId: SCHOOL_ID,
          actorId: "admin-1",
          entity: "student",
          entityId: "s-auth-1",
          operation: "upsert",
          payload: { id: "s-auth-1", name: "Test" },
          status: "inflight",
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("defaults to fail-closed auth even when requireAccessToken is omitted", async () => {
    const fetchSpy = vi.fn();
    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    const controller = new AbortController();
    await expect(
      transport.push(
        {
          opId: generateUuidV7(),
          schoolId: SCHOOL_ID,
          actorId: "admin-1",
          entity: "student",
          entityId: "s-auth-default",
          operation: "upsert",
          payload: { id: "s-auth-default", name: "Test" },
          status: "inflight",
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ status: 401, code: "AUTH_REQUIRED" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects unsupported local-only sync entities immediately with SQLSTATE 0A000", async () => {
    const fetchSpy = vi.fn();
    const transport = createSupabaseHttpTransport({
      baseUrl: "https://example.supabase.co",
      anonKey: "anon-key",
      getAccessToken: () => "test-jwt",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    const controller = new AbortController();
    await expect(
      transport.push(
        {
          opId: generateUuidV7(),
          schoolId: SCHOOL_ID,
          actorId: "admin-1",
          entity: "grading_scale",
          entityId: "grading_scale",
          operation: "upsert",
          payload: {},
          status: "inflight",
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({
      status: 400,
      code: "UNSUPPORTED_SYNC_ENTITY",
      sqlState: "0A000",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("pullRemoteSnapshot strips Postgres nulls and isolates invalid rows so attendance still syncs", async () => {
    const admin = mustActor();
    const sId = generateUuidV7();
    const attId = generateUuidV7();
    const today = new Date().toISOString().slice(0, 10);

    const normalizedSchool = normalizeServerRecord({
      id: SCHOOL_ID,
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "বেজখণ্ড",
      post_office: "",
      upazila: "",
      district: "",
      term_weights: null,
      at_risk_cutoff: null,
      on_track_cutoff: null,
      version: 2,
      updated_at: new Date().toISOString(),
    });
    expect(normalizedSchool).toBeDefined();
    expect("termWeights" in (normalizedSchool ?? {})).toBe(false);
    expect("atRiskCutoff" in (normalizedSchool ?? {})).toBe(false);

    const normalizedStudent = normalizeServerRecord({
      id: sId,
      school_id: SCHOOL_ID,
      class_id: 1,
      roll: 1,
      name: "মেঘনা",
      attendance: null,
      marks: {},
      term_marks: {},
      deleted_at: null,
      version: 1,
      updated_at: new Date().toISOString(),
    });
    expect("attendance" in (normalizedStudent ?? {})).toBe(false);

    const coord = createSyncCoordinator({
      transport: {
        push: async () => ({ applied: true, serverVersion: 1 }),
        fetchEntity: async () => ({ found: false }),
        pullSchoolSnapshot: async () => ({
          schools: [
            normalizedSchool ?? {},
            { id: "bad-school-row", name: null } as unknown as Record<
              string,
              unknown
            >,
          ],
          students: [normalizedStudent ?? {}],
          attendance: [
            normalizeServerRecord({
              id: attId,
              school_id: SCHOOL_ID,
              student_id: sId,
              class_id: 1,
              date: today,
              status: "absent",
              version: 1,
              updated_at: new Date().toISOString(),
            }) ?? {},
          ],
          flnPhases: [],
          mtrRecords: [],
        }),
      },
      isOnline: () => true,
    });

    const applied = await coord.pullRemoteSnapshot(admin);
    expect(applied).toBeGreaterThanOrEqual(3);
    const pulledAtt = await db.attendance
      .where("[schoolId+studentId+date]")
      .equals([SCHOOL_ID, sId, today])
      .first();
    expect(pulledAtt?.status).toBe("absent");
    const pulledStudent = await db.students.get(sId);
    expect(pulledStudent?.attendance).toBe(0);
  });

  it("enqueues syncOutbox entries for every student saved via saveFlnPhaseBatch", async () => {
    const admin = mustActor();
    const st = await saveStudent(admin, {
      id: "1_9",
      classId: 1,
      roll: 9,
      name: "ফাতেমা",
      marks: {},
    });
    await db.syncOutbox.clear();

    const savedIds = await saveFlnPhaseBatch(admin, {
      classId: 1,
      phase: "baseline",
      subject: "bangla",
      patches: [{ student: st, scoresPatch: { bn_1: 45, bn_10: 18 } }],
    });
    expect(savedIds).toEqual([st.id]);

    const flnOutbox = (await db.syncOutbox.toArray()).filter(
      (o) => o.entity === "fln",
    );
    expect(flnOutbox).toHaveLength(1);
    const flnRec = await db.flnPhases
      .where("[schoolId+studentId+phase+subject]")
      .equals([admin.scope.schoolId, st.id, "baseline", "bangla"])
      .first();
    expect(flnRec).toBeDefined();
    expect(flnOutbox[0]?.entityId).toBe(flnRec?.id);
    expect(
      (flnOutbox[0]?.payload as { scores?: Record<string, number | null> })
        ?.scores,
    ).toEqual({ bn_1: 45, bn_10: 18 });
  });

  it("auto-heals Postgres 23505 students_school_id_class_id_roll_key by deleting stale remote graduate", async () => {
    const admin = mustActor();
    await saveStudent(admin, {
      id: "4_15",
      classId: 5,
      roll: 15,
      name: "প্রোমোটেড শিক্ষার্থী",
      marks: {},
    });

    const pushedOps: Array<{ entityId: string; operation: string }> = [];
    let staleDeleted = false;

    const svc = createSyncCoordinator({
      isOnline: () => true,
      transport: {
        push: async (op) => {
          pushedOps.push({ entityId: op.entityId, operation: op.operation });
          if (op.entityId === "5_15" && op.operation === "delete") {
            staleDeleted = true;
            return {
              opId: op.opId,
              applied: true,
              serverVersion: 2,
              serverTimestamp: new Date().toISOString(),
            };
          }
          if (op.entityId === "4_15" && !staleDeleted) {
            throw Object.assign(
              new Error(
                'duplicate key value violates unique constraint "students_school_id_class_id_roll_key"',
              ),
              { status: 409, sqlState: "23505", code: "23505" },
            );
          }
          return {
            opId: op.opId,
            applied: true,
            serverVersion: 2,
            serverTimestamp: new Date().toISOString(),
          };
        },
        fetchEntity: async () => ({ found: false }),
        pullSchoolSnapshot: async () => ({
          schools: [],
          students: staleDeleted
            ? []
            : [
                {
                  id: "5_15",
                  school_id: "school",
                  class_id: 5,
                  roll: 15,
                  version: 1,
                },
              ],
          attendance: [],
          flnPhases: [],
          mtrRecords: [],
        }),
      },
    });

    const firstPass = await svc.drainOnce(admin);
    expect(firstPass.autoMerged).toBe(1);
    expect(firstPass.synced).toBe(1);
    expect(staleDeleted).toBe(true);
    expect(await db.syncConflicts.count()).toBe(0);
    expect(
      pushedOps.some((o) => o.entityId === "5_15" && o.operation === "delete"),
    ).toBe(true);
  });

  it("normalizes snake_case remoteRecord in handleConflict so class_id never causes a false empty-server conflict", async () => {
    const admin = mustActor();
    const stu = await saveStudent(admin, {
      id: "4_5",
      classId: 4,
      roll: 5,
      name: "তানভীর",
      marks: {},
    });
    await db.syncOutbox.clear();
    await db.syncOutbox.put({
      opId: generateUuidV7(),
      schoolId: admin.scope.schoolId,
      actorId: admin.userId,
      entity: "student",
      entityId: stu.id,
      classId: 5,
      operation: "upsert",
      baseVersion: 1,
      baseSnapshot: { ...stu, classId: 4 },
      payload: { ...stu, classId: 5 },
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    let pushCount = 0;
    const svc = createSyncCoordinator({
      isOnline: () => true,
      transport: {
        push: async (op) => {
          pushCount += 1;
          if (pushCount === 1) {
            throw Object.assign(new Error("Version conflict"), {
              status: 409,
              code: "VERSION_CONFLICT",
              serverVersion: 2,
              serverRecord: {
                id: "4_5",
                school_id: "school",
                class_id: 4,
                roll: 5,
                name: "তানভীর",
                version: 2,
              },
            });
          }
          return {
            opId: op.opId,
            applied: true,
            serverVersion: 3,
            serverTimestamp: new Date().toISOString(),
          };
        },
        fetchEntity: async () => ({ found: false }),
      },
    });

    const pass1 = await svc.drainOnce(admin);
    expect(pass1.autoMerged).toBe(1);
    expect(pass1.synced).toBe(1);
    expect(await db.syncConflicts.count()).toBe(0);
  });

  it("pushes multiple queued mutations via single pushBatch RPC and falls back cleanly when BATCH_RPC_UNAVAILABLE", async () => {
    const admin = mustActor();
    await db.classes.put(TEST_CLASS);
    await saveStudent(admin, makeStudent({ roll: 31, name: "ব্যাচ ১" }));
    await saveStudent(admin, makeStudent({ roll: 32, name: "ব্যাচ ২" }));
    await saveStudent(admin, makeStudent({ roll: 33, name: "ব্যাচ ৩" }));

    let batchCalls = 0;
    let singleCalls = 0;
    const batchCoord = createSyncCoordinator({
      transport: {
        push: async () => {
          singleCalls += 1;
          return { applied: true, serverVersion: 2 };
        },
        pushBatch: async (items) => {
          batchCalls += 1;
          return items.map((item) => ({
            opId: item.opId,
            ok: true,
            result: { applied: true, serverVersion: 2 },
          }));
        },
        fetchEntity: async () => ({ found: false }),
      },
      isOnline: () => true,
    });

    const summary = await batchCoord.drainOnce(admin);
    expect(batchCalls).toBe(1);
    expect(singleCalls).toBe(0);
    expect(summary.synced).toBe(3);
    expect(await db.syncOutbox.count()).toBe(0);

    // Now test graceful fallback when apply_sync_batch is not deployed yet
    await saveStudent(admin, makeStudent({ roll: 34, name: "ফলব্যাক ১" }));
    await saveStudent(admin, makeStudent({ roll: 35, name: "ফলব্যাক ২" }));
    let fallbackBatchCalls = 0;
    let fallbackSingleCalls = 0;
    const fallbackCoord = createSyncCoordinator({
      transport: {
        push: async () => {
          fallbackSingleCalls += 1;
          return { applied: true, serverVersion: 2 };
        },
        pushBatch: async () => {
          fallbackBatchCalls += 1;
          throw Object.assign(new Error("apply_sync_batch RPC unavailable"), {
            status: 404,
            code: "BATCH_RPC_UNAVAILABLE",
          });
        },
        fetchEntity: async () => ({ found: false }),
      },
      isOnline: () => true,
    });

    const fallbackSummary = await fallbackCoord.drainOnce(admin);
    expect(fallbackBatchCalls).toBe(1);
    expect(fallbackSingleCalls).toBe(2);
    expect(fallbackSummary.synced).toBe(2);
    expect(await db.syncOutbox.count()).toBe(0);
  });

  it("tracks incremental delta cursor across pullRemoteSnapshot calls and recomputes attendance in batch", async () => {
    const admin = mustActor();
    await db.classes.put(TEST_CLASS);

    const observedSince: Array<string | undefined> = [];
    const coord = createSyncCoordinator({
      transport: {
        push: async () => ({ applied: true, serverVersion: 1 }),
        fetchEntity: async () => ({ found: false }),
        pullSchoolSnapshot: async (_schoolId, opts) => {
          observedSince.push(opts.sinceIso);
          if (observedSince.length === 1) {
            return {
              schools: [],
              students: [
                {
                  id: "1_41",
                  schoolId: "school",
                  classId: 1,
                  roll: 41,
                  name: "ডেল্টা শিক্ষার্থী",
                  marks: {},
                  version: 2,
                  updatedAt: "2026-12-26T10:00:00.000Z",
                },
              ],
              attendance: [
                {
                  id: "1_41_2026-12-20",
                  schoolId: "school",
                  studentId: "1_41",
                  classId: 1,
                  date: "2026-12-20",
                  status: "present",
                  version: 1,
                  updatedAt: "2026-12-26T10:00:05.000Z",
                },
                {
                  id: "1_41_2026-12-21",
                  schoolId: "school",
                  studentId: "1_41",
                  classId: 1,
                  date: "2026-12-21",
                  status: "absent",
                  version: 1,
                  updatedAt: "2026-12-26T10:00:10.000Z",
                },
              ],
              flnPhases: [],
              mtrRecords: [],
              serverCursorIso: "2026-12-26T10:00:10.000Z",
            };
          }
          return {
            schools: [],
            students: [],
            attendance: [],
            flnPhases: [],
            mtrRecords: [],
          };
        },
      },
      isOnline: () => true,
    });

    const applied1 = await coord.pullRemoteSnapshot(admin);
    expect(applied1).toBe(3);
    expect(observedSince[0]).toBeUndefined();

    const pulledStudent = await db.students.get("1_41");
    expect(pulledStudent?.attendance).toBe(50);

    const cursorMeta = await db.meta.get("syncPullCursor:school");
    expect(typeof cursorMeta?.value).toBe("string");

    const applied2 = await coord.pullRemoteSnapshot(admin);
    expect(applied2).toBe(0);
    expect(observedSince[1]).toBe(cursorMeta?.value);
  });

  it("backfillLocalToCloud skips unchanged records matching remote snapshot with 0 server writes", async () => {
    const admin = mustActor({
      id: "admin-delta-bf",
      role: "admin",
      schoolId: "school",
    });

    await db.school.put({
      id: "school",
      name: "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
      village: "বেজখন্ড",
      postOffice: "",
      upazila: "",
      district: "",
      updatedAt: "2026-12-26T10:00:00.000Z",
    });
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "সুমাইয়া",
      marks: { bangla: 80 },
      updatedAt: "2026-12-26T10:00:00.000Z",
    });

    const pushedOps: string[] = [];
    const coord = createSyncCoordinator({
      transport: {
        async fetchEntity() {
          return { found: false };
        },
        async push(item) {
          pushedOps.push(`${item.entity}:${item.entityId}`);
          return { applied: true, serverVersion: 2 };
        },
        async pullSchoolSnapshot() {
          return {
            schools: [
              {
                id: "school",
                name: "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
                village: "বেজখন্ড",
                postOffice: "",
                upazila: "",
                district: "",
              },
            ],
            students: [
              {
                id: "1_1",
                schoolId: "school",
                classId: 1,
                roll: 1,
                name: "সুমাইয়া",
                marks: { bangla: 80 },
              },
            ],
            attendance: [],
            flnPhases: [],
            mtrRecords: [],
          };
        },
      },
      isOnline: () => true,
    });

    const res1 = await coord.backfillLocalToCloud(admin);
    expect(res1.alreadyUpToDate).toBe(true);
    expect(res1.synced).toBe(0);
    expect(res1.skippedUnchanged).toBe(2);
    expect(pushedOps).toHaveLength(0);

    // Mutate only student marks -> only 1 student pushed, school still skipped
    await db.students.update("1_1", { marks: { bangla: 92 } });
    const res2 = await coord.backfillLocalToCloud(admin);
    expect(res2.alreadyUpToDate).toBe(false);
    expect(res2.queuedSchool).toBe(0);
    expect(res2.queuedStudents).toBe(1);
    expect(res2.skippedUnchanged).toBe(1);
    expect(pushedOps).toEqual(["student:1_1"]);
  });

  it("detaches bulk-import listeners from the parent Dexie transaction so syncConflicts never throws SubTransactionError", async () => {
    const admin = mustActor();
    let listenerError: unknown = null;
    let listenerCompleted = false;

    const unsub = subscribeBulkLocalImport(() => {
      void db
        .transaction("rw", [db.syncOutbox, db.syncConflicts], async () => {
          await db.syncConflicts.where("schoolId").equals(SCHOOL_ID).toArray();
        })
        .then(() => {
          listenerCompleted = true;
        })
        .catch((err) => {
          listenerError = err;
        });
    });

    try {
      // Parent transaction intentionally omits db.syncConflicts (matches restoreBackup)
      await db.transaction("rw", [db.syncOutbox], async () => {
        await enqueueOutboxInTx({
          opId: generateUuidV7(),
          actor: admin,
          entity: "batch_import",
          entityId: SCHOOL_ID,
          operation: "batch_import",
          payload: { kind: "restoreBackup" },
        });
      });

      await vi.waitFor(() => {
        expect(listenerCompleted).toBe(true);
      });
      expect(listenerError).toBeNull();
    } finally {
      unsub();
    }
  });
});
