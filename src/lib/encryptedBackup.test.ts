import { describe, it, expect } from "vitest";
import {
  encryptBackup,
  decryptBackup,
  validatePasswordStrength,
} from "./encryptedBackup";

describe("encryptedBackup", () => {
  it("roundtrips a small payload", async () => {
    const json = JSON.stringify({ hello: "world" });
    const enc = await encryptBackup(json, "p@ssw0rd");
    expect(enc.iv).toBeTruthy();
    expect(enc.salt).toBeTruthy();
    expect(enc.ciphertext).toBeTruthy();
    expect(await decryptBackup(enc, "p@ssw0rd")).toBe(json);
  });

  it("roundtrips a large payload without stack overflow", async () => {
    const json = JSON.stringify({ data: "x".repeat(500_000) });
    const enc = await encryptBackup(json, "p@ssw0rd");
    expect(await decryptBackup(enc, "p@ssw0rd")).toBe(json);
  });

  it("fails with the wrong password", async () => {
    const enc = await encryptBackup("secret", "right");
    await expect(decryptBackup(enc, "wrong")).rejects.toThrow();
  });

  it("roundtrips flnPhases and mtrRecords identically", async () => {
    const original = {
      students: [{ id: "1_1", classId: 1, roll: 1, name: "আলী", marks: {} }],
      mtrRecords: [
        {
          id: "m1",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          banglaReading: "yes",
          mathFourRules: "no",
          englishReading: "yes",
          phase: "baseline",
        },
      ],
      flnPhases: [
        {
          id: "1_1_baseline_bangla",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          phase: "baseline",
          subject: "bangla",
          scores: { odd: 3, even: null },
        },
      ],
    };
    const enc = await encryptBackup(JSON.stringify(original), "p@ssw0rd!");
    const decrypted = await decryptBackup(enc, "p@ssw0rd!");
    const parsed = JSON.parse(decrypted);
    expect(parsed.flnPhases).toEqual(original.flnPhases);
    expect(parsed.mtrRecords).toEqual(original.mtrRecords);
    expect(parsed.students).toEqual(original.students);
  });

  it("reports wrong passphrase in Bengali", async () => {
    const enc = await encryptBackup("secret", "right");
    await expect(decryptBackup(enc, "wrong")).rejects.toThrow(/ভুল পাসওয়ার্ড/);
  });
});

describe("validatePasswordStrength", () => {
  it("rejects weak passwords with Bengali feedback", () => {
    const result = validatePasswordStrength("abc");
    expect(result.score).toBeLessThan(4);
    expect(result.feedback.length).toBeGreaterThan(0);
  });

  it("scores strong passwords at max", () => {
    const result = validatePasswordStrength("Abc123!@#");
    expect(result.score).toBe(result.max);
    expect(result.feedback).toEqual([]);
  });
});
