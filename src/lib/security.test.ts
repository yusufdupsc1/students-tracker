import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sanitizeReturnUrl as sanitizeReturnTo } from "../lib/navigation";
import { exportCsv, escapeCsvField, importCsvFile } from "../lib/importCsv";
import { applyBackup } from "../lib/backup";
import { importJsonFile } from "../lib/importJson";
import { db } from "../db/schema";
import type { Student } from "../types";
import {
  isLockedOut,
  recordFailedAttempt,
  resetLoginAttemptsForTesting,
  signInLocal,
  signUpLocal,
  hashPassword,
  verifyPassword,
  changePassword,
  isSessionExpired,
  loadProfileLocal,
} from "../lib/localAuth";
import {
  sanitizeInputText,
  containsPrototypePollution,
  cleanObject,
} from "../lib/sanitization";
import { buildWhatsAppLink } from "../lib/phone";

const WRONG_PASSWORD_ERROR = "ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।";
const LOCKOUT_ERROR =
  "অনেকবার ভুল পাসওয়ার্ড দিয়েছেন। ৩০ সেকেন্ড পরে আবার চেষ্টা করুন।";

describe("Staff Security Engineer Regression Suite", () => {
  beforeEach(() => {
    localStorage.clear();
    resetLoginAttemptsForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  describe("1. Brute-force login throttling & persistent backoff", () => {
    beforeEach(async () => {
      await db.users.clear();
    });

    it("locks out after 5 wrong passwords and accepts valid password after 30s window", async () => {
      const email = "headmaster@bejkhonda.edu.bd";
      const password = "MasterPassword123";

      await signUpLocal(email, password, "প্রধান শিক্ষক", "বেজখণ্ড সঃ প্রাঃ");

      for (let i = 0; i < 5; i++) {
        await expect(signInLocal(email, "wrong-password")).rejects.toThrow(
          WRONG_PASSWORD_ERROR,
        );
      }
      expect(isLockedOut(email).locked).toBe(true);

      // Attempts during lockout are rejected even with correct password
      await expect(signInLocal(email, password)).rejects.toThrow(LOCKOUT_ERROR);

      // Simulate 30s window elapsing
      vi.useFakeTimers();
      vi.advanceTimersByTime(30 * 1000 + 1);
      expect(isLockedOut(email).locked).toBe(false);
      vi.useRealTimers();

      resetLoginAttemptsForTesting();
      const { user, profile } = await signInLocal(email, password);
      expect(user.email).toBe(email);
      expect(profile.role).toBe("admin");
    });

    it("persists lockout state in localStorage so reloads cannot bypass lockout", () => {
      const email = "attacker-target@school.edu.bd";
      for (let i = 0; i < 5; i++) {
        recordFailedAttempt(email);
      }
      expect(isLockedOut(email).locked).toBe(true);

      // Check that localStorage contains the persistent lockout record
      const rawStored = localStorage.getItem(`bejkhonda-lockout-${email}`);
      expect(rawStored).not.toBeNull();
      const parsed = JSON.parse(rawStored!);
      expect(parsed.count).toBe(5);
      expect(parsed.lockUntil).toBeGreaterThan(Date.now());
    });

    it("resets failure counter upon successful login", async () => {
      const email = "teacher1@bejkhonda.edu.bd";
      await signUpLocal(email, "pass123456", "সহকারী শিক্ষক", "বেজখণ্ড");

      for (let i = 0; i < 4; i++) {
        await signInLocal(email, "wrong").catch(() => {});
      }
      expect(isLockedOut(email).locked).toBe(false);

      await signInLocal(email, "pass123456");
      expect(isLockedOut(email).locked).toBe(false);

      // A single failure starts counter anew
      await signInLocal(email, "wrong").catch(() => {});
      expect(isLockedOut(email).locked).toBe(false);
    });
  });

  describe("2. Open-redirect prevention (sanitizeReturnUrl)", () => {
    it("blocks external protocols and origins", () => {
      expect(sanitizeReturnTo("https://evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("http://evil.com/app", "/app")).toBe("/app");
      expect(sanitizeReturnTo("ftp://evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("file:///etc/passwd", "/app")).toBe("/app");
    });

    it("blocks protocol-relative URLs and backslash evasion tricks", () => {
      expect(sanitizeReturnTo("//evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("//evil.com/app", "/app")).toBe("/app");
      expect(sanitizeReturnTo("///evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/\\evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("\\evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\\something", "/app")).toBe("/app");
    });

    it("blocks script execution schemes and data URIs", () => {
      expect(sanitizeReturnTo("javascript:alert(1)", "/app")).toBe("/app");
      expect(sanitizeReturnTo("javascript:void(0)", "/app")).toBe("/app");
      expect(sanitizeReturnTo("data:text/html,<script>alert(1)</script>", "/app")).toBe("/app");
    });

    it("blocks control characters and newline injection", () => {
      expect(sanitizeReturnTo("/app\r\nevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\nevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\tevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\x00evil", "/app")).toBe("/app");
    });

    it("blocks unauthorized routes outside app hierarchy", () => {
      expect(sanitizeReturnTo("/admin", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/api/internal", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/secrets", "/app")).toBe("/app");
    });

    it("allows valid internal routes with query params and hash", () => {
      expect(sanitizeReturnTo("/app")).toBe("/app");
      expect(sanitizeReturnTo("/app/report-card?classId=1&roll=2", "/app")).toBe(
        "/app/report-card?classId=1&roll=2",
      );
      expect(sanitizeReturnTo("/app/settings#danger-zone", "/app")).toBe(
        "/app/settings#danger-zone",
      );
      expect(sanitizeReturnTo("/login", "/app")).toBe("/login");
      expect(sanitizeReturnTo("/signup", "/app")).toBe("/signup");
      expect(sanitizeReturnTo("/", "/app")).toBe("/");
    });
  });

  describe("3. CSV formula injection defense (escapeCsvField & exportCsv)", () => {
    beforeEach(async () => {
      await db.classes.clear();
      await db.students.clear();
      await db.classes.put({
        id: 1,
        name: "এক",
        schoolId: "school",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 100 }],
      });
    });

    it("neutralizes dangerous spreadsheet formula prefixes (=, +, -, @, \\t, \\r, %, |)", () => {
      expect(escapeCsvField("=SUM(1,1)")).toBe('"\t=SUM(1,1)"');
      expect(escapeCsvField("+cmd|' /C calc'!A0")).toBe("\t+cmd|' /C calc'!A0");
      expect(escapeCsvField("-2+3*4")).toBe("\t-2+3*4");
      expect(escapeCsvField("@AVERAGE(A1:A10)")).toBe("\t@AVERAGE(A1:A10)");
      expect(escapeCsvField("\t=1+1")).toBe("\t\t=1+1");
      expect(escapeCsvField("\r=1+1")).toBe('"\t\r=1+1"');
      expect(escapeCsvField("%0a=1+1")).toBe("\t%0a=1+1");
      expect(escapeCsvField("|cmd.exe")).toBe("\t|cmd.exe");
    });

    it("preserves safe values without altering content", () => {
      expect(escapeCsvField("Rahim")).toBe("Rahim");
      expect(escapeCsvField("01712345678")).toBe("01712345678");
      expect(escapeCsvField("100")).toBe("100");
    });

    it("escapes fields with commas and double quotes correctly", () => {
      expect(escapeCsvField('John "Jack" Doe')).toBe('"John ""Jack"" Doe"');
      expect(escapeCsvField("Village, Upazila")).toBe('"Village, Upazila"');
    });

    it("neutralizes formula injections when exporting roster to CSV", async () => {
      await db.students.put({
        id: "1_1",
        classId: 1,
        roll: 1,
        schoolId: "school",
        name: "=SUM(1,1)",
        guardian: "+8801712345678",
        village: "-গ্রাম",
        attendance: 90,
        marks: { "বাংলা": null },
      } as Student);

      await db.students.put({
        id: "1_2",
        classId: 1,
        roll: 2,
        schoolId: "school",
        name: "@এভিল",
        guardian: "%13%10calc",
        village: "|dangerous",
        attendance: 80,
        marks: { "বাংলা": 95 },
      } as Student);

      const csv = await exportCsv();
      const rows = csv.split("\n");
      expect(rows[1]).toContain('1,1,"\t=SUM(1,1)",');
      expect(rows[1]).toContain("\t+8801712345678");
      expect(rows[1]).toContain("\t-গ্রাম");

      const rollTwo = rows.find((r) => r.startsWith("1,2,"));
      expect(rollTwo).toBeDefined();
      expect(rollTwo).toContain("\t@এভিল");
      expect(rollTwo).toContain("\t%13%10calc");
      expect(rollTwo).toContain("\t|dangerous");
    });
  });

  describe("4. XSS payload neutralization in student names & remarks", () => {
    it("strips script, iframe, and object tags while preserving valid names", () => {
      expect(sanitizeInputText("<script>alert('XSS')</script>Md. Rahim")).toBe(
        "Md. Rahim",
      );
      expect(sanitizeInputText("<img src=x onerror=alert(1)>করিম")).toBe(
        "করিম",
      );
      expect(
        sanitizeInputText('<iframe src="https://attacker.com"></iframe>'),
      ).toBe("");
      expect(
        sanitizeInputText("<svg onload=alert(document.cookie)>"),
      ).toBe("");
    });

    it("strips dangerous pseudo-protocols like javascript: and data:", () => {
      expect(sanitizeInputText("javascript:alert(1)")).toBe("alert(1)");
      expect(sanitizeInputText("data:text/html,<script>alert(1)</script>")).toBe(
        "text/html,",
      );
    });

    it("preserves authentic Bengali student names, numbers, and punctuation", () => {
      expect(sanitizeInputText("মোঃ কামরুল হাসান")).toBe("মোঃ কামরুল হাসান");
      expect(sanitizeInputText("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়")).toBe(
        "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      );
      expect(sanitizeInputText("রোল: ১২, ক্লাস: ৫")).toBe("রোল: ১২, ক্লাস: ৫");
    });

    it("neutralizes XSS payloads ingested through CSV files", async () => {
      const csvData = `Class,Roll,Name,Guardian,Village\n1,1,"<script>alert('hacked')</script>সুমন","<img src=x onerror=steal()>পিতা","গ্রাম"`;
      const file = new File([csvData], "xss_students.csv", { type: "text/csv" });
      const result = await importCsvFile(file);
      expect(result.students[0].name).toBe("সুমন");
      expect(result.students[0].name).not.toContain("<script>");
      expect(result.students[0].guardian).toBe("পিতা");
      expect(result.students[0].guardian).not.toContain("<img");
    });

    it("neutralizes XSS payloads ingested through JSON files", async () => {
      const jsonData = JSON.stringify([
        {
          classId: 1,
          roll: 1,
          name: "<script>alert('json-xss')</script>আরিফ",
          guardian: "<iframe src='evil.com'></iframe>মা",
        },
      ]);
      const file = new File([jsonData], "xss_students.json", {
        type: "application/json",
      });
      const result = await importJsonFile(file);
      expect(result.students[0].name).toBe("আরিফ");
      expect(result.students[0].name).not.toContain("<script>");
      expect(result.students[0].guardian).toBe("মা");
    });
  });

  describe("5. WebCrypto PBKDF2 Password Hashing & Migration", () => {
    it("derives key using PBKDF2 with 100,000 iterations and pbkdf2$ prefix", async () => {
      const email = "teacher@school.edu.bd";
      const hash = await hashPassword("securePassword123", email);
      expect(hash.startsWith("pbkdf2$100000$")).toBe(true);
      expect(hash.length).toBeGreaterThan(40);
    });

    it("produces deterministic hash for identical password and salt", async () => {
      const hash1 = await hashPassword("password123", "same@school.bd");
      const hash2 = await hashPassword("password123", "same@school.bd");
      expect(hash1).toBe(hash2);
    });

    it("produces distinct hashes for different salts", async () => {
      const hash1 = await hashPassword("password123", "user1@school.bd");
      const hash2 = await hashPassword("password123", "user2@school.bd");
      expect(hash1).not.toBe(hash2);
    });

    it("email salting is case-insensitive", async () => {
      const hashLower = await hashPassword("password123", "teacher@school.bd");
      const hashUpper = await hashPassword("password123", "TEACHER@SCHOOL.BD");
      expect(hashLower).toBe(hashUpper);
    });

    it("verifies and seamlessly upgrades legacy SHA-256 hashes on login", async () => {
      await db.users.clear();
      const email = "legacy-user@bejkhonda.edu.bd";
      const legacyPassword = "myOldPassword";

      // Manually calculate legacy SHA-256 hash
      const enc = new TextEncoder();
      const digestBuf = await crypto.subtle.digest(
        "SHA-256",
        enc.encode(`${email}::${legacyPassword}`),
      );
      const legacyHex = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      await db.users.put({
        id: "legacy-uid-1",
        email,
        fullName: "পুরাতন শিক্ষক",
        passwordHash: legacyHex,
        role: "teacher",
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Verify that verifyPassword detects legacy hash and flags needsUpgrade
      const verification = await verifyPassword(
        legacyPassword,
        email,
        legacyHex,
      );
      expect(verification.valid).toBe(true);
      expect(verification.needsUpgrade).toBe(true);

      // Sign-in with the legacy password must succeed and upgrade to PBKDF2
      const { user } = await signInLocal(email, legacyPassword);
      expect(user.email).toBe(email);

      const updatedUser = await db.users.get("legacy-uid-1");
      expect(updatedUser?.passwordHash.startsWith("pbkdf2$100000$")).toBe(true);

      // Subsequent sign-in uses the upgraded PBKDF2 hash
      const { user: user2 } = await signInLocal(email, legacyPassword);
      expect(user2.email).toBe(email);
    });
  });

  describe("6. Role enforcement & session invalidation on password change", () => {
    beforeEach(async () => {
      await db.users.clear();
    });

    it("invalidates active sessions when password is changed", async () => {
      const email = "admin@bejkhonda.edu.bd";
      const oldPass = "InitialPass123";
      const newPass = "NewSecurePass456";

      const { user } = await signUpLocal(
        email,
        oldPass,
        "হেডমাস্টার",
        "বেজখণ্ড বিদ্যালয়",
      );

      // Create an old session timestamped 5 seconds in the past
      const fiveSecondsAgo = new Date(Date.now() - 5000).toISOString();
      const oldSession = { ...user, lastAuth: fiveSecondsAgo };

      // Change password (stamps passwordChangedAt: nowISO())
      await changePassword(email, oldPass, newPass);

      // The old session's lastAuth is now older than the user's passwordChangedAt
      const updatedUser = await db.users.get(user.id);
      expect(updatedUser?.passwordChangedAt).toBeDefined();

      const expired = isSessionExpired(oldSession, updatedUser?.passwordChangedAt);
      expect(expired).toBe(true);

      // loadProfileLocal must reject the old session
      const profile = await loadProfileLocal(user.id, oldSession.lastAuth);
      expect(profile).toBeNull();
    });

    it("enforces absolute session timeout of 7 days (SESSION_MAX_AGE_MS)", () => {
      const eightDaysAgo = new Date(
        Date.now() - 8 * 24 * 60 * 60 * 1000,
      ).toISOString();
      const staleSession = {
        id: "uid-123",
        email: "test@school.bd",
        lastAuth: eightDaysAgo,
      };

      expect(isSessionExpired(staleSession)).toBe(true);

      const freshSession = {
        id: "uid-123",
        email: "test@school.bd",
        lastAuth: new Date().toISOString(),
      };
      expect(isSessionExpired(freshSession)).toBe(false);
    });
  });

  describe("7. Phone validation before WhatsApp link generation", () => {
    it("generates valid https://wa.me/ link for authentic Bangladeshi numbers", () => {
      const link1 = buildWhatsAppLink("01712345678", "ফলাফল: জিপিএ ৫.০০");
      expect(link1).toBe(
        `https://wa.me/8801712345678?text=${encodeURIComponent("ফলাফল: জিপিএ ৫.০০")}`,
      );

      const link2 = buildWhatsAppLink("+8801812345678", "নোটিশ");
      expect(link2).toContain("https://wa.me/8801812345678?text=");

      const link3 = buildWhatsAppLink("8801912345678", "স্বাগতম");
      expect(link3).toContain("https://wa.me/8801912345678?text=");
    });

    it("rejects invalid Bangladeshi numbers with an error", () => {
      expect(() => buildWhatsAppLink("12345", "test")).toThrow(
        "১১ ডিজিট হতে হবে",
      );
      expect(() => buildWhatsAppLink("01012345678", "test")).toThrow(
        "অকার্যকর অপারেটর কোড",
      );
      expect(() => buildWhatsAppLink("javascript:alert(1)", "test")).toThrow();
      expect(() => buildWhatsAppLink("", "test")).toThrow("ফোন নম্বর দেওয়া হয়নি");
    });
  });

  describe("8. Prototype-pollution defense", () => {
    it("detects prototype pollution keys via containsPrototypePollution", () => {
      expect(
        containsPrototypePollution(
          JSON.parse('{"__proto__": {"evil": true}}'),
        ),
      ).toBe(true);
      expect(containsPrototypePollution({ constructor: "bad" })).toBe(true);
      expect(containsPrototypePollution({ nested: { prototype: {} } })).toBe(true);
      expect(containsPrototypePollution({ safeKey: "safeValue" })).toBe(false);
    });

    it("rejects backup files containing prototype pollution keys", async () => {
      const pollutedBackup = JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        students: [
          JSON.parse('{"__proto__": {"polluted": true}, "name": "Hack", "classId": 1, "roll": 1, "marks": {}}'),
        ],
        classes: [],
        gradingScale: [],
      });
      await expect(applyBackup(pollutedBackup)).rejects.toThrow();
    });

    it("rejects JSON import files containing prototype pollution keys", async () => {
      const pollutedJson =
        '{"__proto__": {"admin": true}, "students": [{"classId": 1, "roll": 1, "name": "Student"}]}';
      const file = new File([pollutedJson], "polluted.json", {
        type: "application/json",
      });
      await expect(importJsonFile(file)).rejects.toThrow();
    });

    it("cleanObject drops forbidden prototype pollution keys", () => {
      const dirty = {
        name: "test",
        __proto__: { evil: true },
        prototype: { bad: 1 },
        constructor: "polluted",
      } as Record<string, unknown>;
      const cleaned = cleanObject(dirty);
      expect(cleaned.name).toBe("test");
      expect(cleaned.constructor).toBeUndefined();
    });
  });
});
