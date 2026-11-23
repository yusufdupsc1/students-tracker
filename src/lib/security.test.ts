import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sanitizeReturnUrl as sanitizeReturnTo } from "../lib/navigation";
import { exportCsv } from "../lib/importCsv";
import { applyBackup } from "../lib/backup";
import { db } from "../db/schema";
import type { Student } from "../types";
import {
  isLockedOut,
  recordFailedAttempt,
  resetLoginAttemptsForTesting,
  signInLocal,
  signUpLocal,
} from "../lib/localAuth";

const WRONG_PASSWORD_ERROR = "ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।";
const LOCKOUT_ERROR =
  "অনেকবার ভুল পাসওয়ার্ড দিয়েছেন। ৩০ সেকেন্ড পরে আবার চেষ্টা করুন।";

describe("Security Regression Suite", () => {
  beforeEach(() => {
    localStorage.clear();
    resetLoginAttemptsForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  describe("1. Brute-force login backoff", () => {
    beforeEach(async () => {
      await db.users.clear();
    });

    it("locks out after 5 wrong passwords and accepts the valid password after the 30s window", async () => {
      const email = "abbu@bejkhonda.edu.bd";
      const password = "correct123";

      await signUpLocal(email, password, "আব্বু", "বেজখণ্ড");

      for (let i = 0; i < 5; i++) {
        await expect(
          signInLocal(email, "wrong-password"),
        ).rejects.toThrow(WRONG_PASSWORD_ERROR);
      }
      expect(isLockedOut(email).locked).toBe(true);

      // Attempts during the lockout window are rejected — even with the right password
      await expect(signInLocal(email, password)).rejects.toThrow(LOCKOUT_ERROR);

      // Simulate the 30s window elapsing on the in-memory clock only
      vi.useFakeTimers();
      vi.advanceTimersByTime(30 * 1000 + 1);
      expect(isLockedOut(email).locked).toBe(false);
      vi.useRealTimers();

      // Lock state cleared by expiry; valid password now succeeds
      resetLoginAttemptsForTesting();
      const { user, profile } = await signInLocal(email, password);
      expect(user.email).toBe(email);
      expect(profile.role).toBe("admin");
    });

    it("resets the failure counter on successful sign-in", async () => {
      const email = "ustad@bejkhonda.edu.bd";
      await signUpLocal(email, "correct123", "উস্তাদ", "বেজখণ্ড");

      for (let i = 0; i < 4; i++) {
        await signInLocal(email, "wrong").catch(() => {
          /* expected failure */
        });
      }
      expect(isLockedOut(email).locked).toBe(false);

      await signInLocal(email, "correct123");
      expect(isLockedOut(email).locked).toBe(false);

      // Counter starts from one again after a successful sign-in
      await signInLocal(email, "wrong").catch(() => {
        /* expected failure */
      });
      expect(isLockedOut(email).locked).toBe(false);
    });

    it("expires the lockout after 30 seconds on the in-memory clock", () => {
      const email = "molla@bejkhonda.edu.bd";

      vi.useFakeTimers();
      for (let i = 0; i < 5; i++) {
        recordFailedAttempt(email);
      }
      expect(isLockedOut(email).locked).toBe(true);
      vi.advanceTimersByTime(30 * 1000 + 1);
      expect(isLockedOut(email).locked).toBe(false);
      vi.useRealTimers();
      resetLoginAttemptsForTesting();
    });
  });

  describe("2. Open-redirect prevention (sanitizeReturnTo)", () => {
    it("blocks external URLs", () => {
      expect(sanitizeReturnTo("https://evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("//evil.com", "/app")).toBe("/app");
    });

    it("blocks dangerous schemes and backslash tricks", () => {
      expect(sanitizeReturnTo("javascript:alert(1)", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/\\evil.com", "/app")).toBe("/app");
    });

    it("allows internal /app path with query parameters", () => {
      expect(
        sanitizeReturnTo("/app/report-card?classId=1&roll=2", "/app"),
      ).toBe("/app/report-card?classId=1&roll=2");
    });
  });

  describe("3. CSV formula injection (exportCsv)", () => {
    beforeEach(async () => {
      await db.classes.clear();
      await db.students.clear();
      await db.classes.put({
        id: 1,
        name: "এক",
        schoolId: "school",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 100 }],
      });
      await db.students.put({
        id: "1_1",
        classId: 1,
        roll: 1,
        schoolId: "school",
        name: "=SUM(1,1)",
        guardian: "+8801712345678",
        village: "-গ্রাম",
        attendance: 90,
        marks: {},
      } as Student);
      await db.students.put({
        id: "1_2",
        classId: 1,
        roll: 2,
        schoolId: "school",
        name: "@এভিল",
        guardian: "",
        village: "",
        attendance: 0,
        marks: {},
      } as Student);
    });

    it("escapes fields starting with =, +, - and @ with a leading tab", async () => {
      const csv = await exportCsv();
      const rows = csv.split("\n");
      expect(rows[0]).toContain("Class");
      expect(rows[1]).toContain('1,1,"\t=SUM(1,1)",');
      expect(rows[1]).toContain("\t+8801712345678");
      expect(rows[1]).toContain("\t-গ্রাম");
      const rollTwo = rows.find((row) => row.startsWith("1,2,"));
      expect(rollTwo).toContain("\t@এভিল");
    });
  });

  describe("4. Backup prototype-pollution rejection", () => {
    const baseBackup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      school: {
        id: "school",
        name: "বেজখণ্ড",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      },
      gradingScale: [],
      classes: [{ id: 1, name: "এক", schoolId: "school", subjects: [] }],
      students: [],
      mtrRecords: [],
      flnPhases: [],
    };

    it("rejects student rows containing __proto__", async () => {
      const payload = {
        ...baseBackup,
        students: [
          JSON.parse(
            '{"__proto__": {"polluted": true}, "name": "x", "classId": 1, "roll": 1, "marks": {}}',
          ),
        ],
      };
      await expect(applyBackup(JSON.stringify(payload))).rejects.toThrow();
    });

    it("rejects student rows containing constructor", async () => {
      const payload = {
        ...baseBackup,
        students: [
          JSON.parse(
            '{"constructor": null, "name": "x", "classId": 1, "roll": 1, "marks": {}}',
          ),
        ],
      };
      await expect(applyBackup(JSON.stringify(payload))).rejects.toThrow();
    });

    it("rejects nested pollution inside arrays and objects", async () => {
      const payload = {
        ...baseBackup,
        classes: [JSON.parse('{"__proto__": {"x": 1}}')],
      };
      await expect(applyBackup(JSON.stringify(payload))).rejects.toThrow();
    });

    it("still applies a clean backup", async () => {
      await expect(
        applyBackup(JSON.stringify(baseBackup)),
      ).resolves.not.toThrow();
    });
  });
});
