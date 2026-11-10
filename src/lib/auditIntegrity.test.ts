import { describe, it, expect } from "vitest";
import {
  canonicalJsonStringify,
  computeAuditEntryHash,
  GENESIS_AUDIT_HASH,
  sealAuditChain,
  verifyAuditChain,
  type AuditableRecord,
} from "./auditIntegrity";

describe("Tamper-Evident Audit Hash Chain (SHA-256)", () => {
  const sampleRecords: AuditableRecord[] = [
    {
      id: "a1",
      schoolId: "school_1",
      actorId: "u_admin",
      action: "student.create",
      entity: "student",
      entityId: "st_1",
      timestamp: "2027-01-02T04:00:00.000Z",
      details: { roll: 1, classId: 3 },
    },
    {
      id: "a2",
      schoolId: "school_1",
      actorId: "u_teacher",
      action: "marks.update",
      entity: "student",
      entityId: "st_1",
      timestamp: "2027-01-02T04:05:00.000Z",
      details: { subject: "math", score: 92 },
    },
    {
      id: "a3",
      schoolId: "school_1",
      actorId: "u_admin",
      action: "settings.approve",
      entity: "school",
      entityId: "school_1",
      timestamp: "2027-01-02T04:10:00.000Z",
      details: { approved: true },
    },
  ];

  it("canonicalizes object keys deterministically regardless of insertion order", () => {
    const a = canonicalJsonStringify({ z: 1, a: { d: 4, b: 2 } });
    const b = canonicalJsonStringify({ a: { b: 2, d: 4 }, z: 1 });
    expect(a).toBe(b);
  });

  it("seals and verifies an untampered chain", async () => {
    const chain = await sealAuditChain(sampleRecords);
    expect(chain).toHaveLength(3);
    expect(chain[0]?.prevHash).toBe(GENESIS_AUDIT_HASH);
    expect(chain[1]?.prevHash).toBe(chain[0]?.entryHash);
    expect(chain[2]?.prevHash).toBe(chain[1]?.entryHash);

    const verification = await verifyAuditChain(chain);
    expect(verification.valid).toBe(true);
    expect(verification.checkedCount).toBe(3);
    expect(verification.brokenIndex).toBeNull();
  });

  it("detects silent payload tampering in the middle of the chain", async () => {
    const chain = await sealAuditChain(sampleRecords);
    const tampered = chain.map((node, idx) =>
      idx === 1
        ? {
            ...node,
            record: {
              ...node.record,
              details: { subject: "math", score: 100 },
            },
          }
        : node,
    );

    const verification = await verifyAuditChain(tampered);
    expect(verification.valid).toBe(false);
    expect(verification.brokenIndex).toBe(1);
    expect(verification.reason).toContain("Tampered payload");
  });

  it("detects silent row deletion or reordering", async () => {
    const chain = await sealAuditChain(sampleRecords);
    const deletedMiddle = [chain[0]!, chain[2]!];
    const verification = await verifyAuditChain(deletedMiddle);
    expect(verification.valid).toBe(false);
    expect(verification.brokenIndex).toBe(1);
    expect(verification.reason).toContain("Chain linkage broken");
  });

  it("produces 64-char hex SHA-256 hashes", async () => {
    const hash = await computeAuditEntryHash(sampleRecords[0]!);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
