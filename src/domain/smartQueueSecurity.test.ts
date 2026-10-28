import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  compareOutboxPriority,
  getSyncEntityPriority,
  hasForbiddenPrototypeKey,
  MAX_OUTBOX_PAYLOAD_BYTES,
  RetryBudget,
  validateOutboundPayloadInvariant,
  type SyncOutboxRecord,
} from "./sync";

function makeOutbox(
  overrides: Partial<SyncOutboxRecord> = {},
): SyncOutboxRecord {
  return {
    opId: "019424f0-0000-7000-8000-000000000001",
    schoolId: "school_alpha",
    actorId: "actor_1",
    entity: "student",
    entityId: "st_1",
    operation: "upsert",
    payload: { id: "st_1", schoolId: "school_alpha", name: "আব্দুল্লাহ" },
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: "2027-01-02T04:00:00.000Z",
    updatedAt: "2027-01-02T04:00:00.000Z",
    ...overrides,
  };
}

describe("Smart Queue Priority, Pre-Flight Invariants, Retry Budget & Security", () => {
  it("orders parent/infrastructure entities ahead of dependent transactional entities", () => {
    expect(getSyncEntityPriority("school")).toBeLessThan(
      getSyncEntityPriority("classes"),
    );
    expect(getSyncEntityPriority("classes")).toBeLessThan(
      getSyncEntityPriority("student"),
    );
    expect(getSyncEntityPriority("student")).toBeLessThan(
      getSyncEntityPriority("attendance"),
    );
    expect(getSyncEntityPriority("attendance")).toBeLessThan(
      getSyncEntityPriority("batch_import"),
    );

    const items = [
      makeOutbox({
        opId: "op_audit",
        entity: "batch_import",
        createdAt: "2027-01-02T04:00:01.000Z",
      }),
      makeOutbox({
        opId: "op_att",
        entity: "attendance",
        createdAt: "2027-01-02T04:00:02.000Z",
      }),
      makeOutbox({
        opId: "op_student",
        entity: "student",
        createdAt: "2027-01-02T04:00:03.000Z",
      }),
      makeOutbox({
        opId: "op_school",
        entity: "school",
        createdAt: "2027-01-02T04:00:04.000Z",
      }),
    ];

    const sorted = [...items].sort(compareOutboxPriority);
    expect(sorted.map((x) => x.entity)).toEqual([
      "school",
      "student",
      "attendance",
      "batch_import",
    ]);
  });

  it("quarantines cross-tenant payload mismatch before network dispatch", () => {
    const poisoned = makeOutbox({
      schoolId: "school_alpha",
      payload: { id: "st_1", schoolId: "school_beta", name: "Leak" },
    });
    const res = validateOutboundPayloadInvariant(poisoned);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVARIANT_TENANT_MISMATCH");
    }
  });

  it("blocks prototype pollution keys recursively", () => {
    const malicious = JSON.parse('{"nested":{"__proto__":{"isAdmin":true}}}');
    expect(hasForbiddenPrototypeKey(malicious)).toBe(true);

    const poisoned = makeOutbox({ payload: malicious });
    const res = validateOutboundPayloadInvariant(poisoned);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVARIANT_PROTOTYPE_POLLUTION");
    }
  });

  it("rejects oversized payloads exceeding MAX_OUTBOX_PAYLOAD_BYTES", () => {
    const huge = makeOutbox({
      payload: {
        schoolId: "school_alpha",
        blob: "x".repeat(MAX_OUTBOX_PAYLOAD_BYTES + 100),
      },
    });
    const res = validateOutboundPayloadInvariant(huge);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVARIANT_PAYLOAD_TOO_LARGE");
    }
  });

  it("passes valid tenant-scoped payloads through invariant gate", () => {
    const valid = makeOutbox();
    const res = validateOutboundPayloadInvariant(valid);
    expect(res.ok).toBe(true);
  });

  it("enforces sliding-window SRE retry budget to prevent retry storms", () => {
    const budget = new RetryBudget({
      windowMs: 60_000,
      minRetriesPerWindow: 2,
      maxRetryRatio: 0.25,
    });
    const t0 = 1_000_000;
    budget.recordRequest(t0);
    budget.recordRequest(t0 + 100);

    // Minimum floor allows 2 retries
    expect(budget.tryConsumeRetry(t0 + 200)).toBe(true);
    expect(budget.tryConsumeRetry(t0 + 300)).toBe(true);
    // 3rd retry in same window is shed
    expect(budget.tryConsumeRetry(t0 + 400)).toBe(false);
    expect(budget.getSnapshot(t0 + 400).exhausted).toBe(true);

    // Once window rolls over, budget recovers automatically
    expect(budget.tryConsumeRetry(t0 + 61_000)).toBe(true);
  });

  it("enforces COOP & CORP isolation headers in both vercel.json and nginx-security-headers.conf", () => {
    const rootDir = path.resolve(__dirname, "../..");
    const vercel = fs.readFileSync(path.join(rootDir, "vercel.json"), "utf8");
    const nginx = fs.readFileSync(
      path.join(rootDir, "nginx-security-headers.conf"),
      "utf8",
    );
    expect(vercel).toContain("Cross-Origin-Opener-Policy");
    expect(vercel).toContain("Cross-Origin-Resource-Policy");
    expect(nginx).toContain('Cross-Origin-Opener-Policy "same-origin"');
    expect(nginx).toContain('Cross-Origin-Resource-Policy "same-origin"');
  });
});
