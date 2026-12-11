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
  normalizeAndValidateText,
  escapeHtml,
  validateLogoDataUrl,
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
        await expect(signInLocal(email, "wrong")).rejects.toThrow();
      }
      expect(isLockedOut(email).locked).toBe(false);

      await signInLocal(email, "pass123456");
      expect(isLockedOut(email).locked).toBe(false);

      // A single failure starts counter anew
      await expect(signInLocal(email, "wrong")).rejects.toThrow();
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
      expect(
        sanitizeReturnTo("data:text/html,<script>alert(1)</script>", "/app"),
      ).toBe("/app");
    });

    it("blocks control characters and newline injection", () => {
      expect(sanitizeReturnTo("/app\r\nevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\nevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\tevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app\x00evil", "/app")).toBe("/app");
    });

    it("blocks unauthorized routes and /app prefix-boundary tricks", () => {
      expect(sanitizeReturnTo("/admin", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/api/internal", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/secrets", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/apparatus", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/app-phish/steal", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/apple?next=1", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/login-evil", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/%5cevil.com", "/app")).toBe("/app");
      expect(sanitizeReturnTo("/%2f/evil.com", "/app")).toBe("/app");
    });

    it("allows valid internal routes with query params and hash", () => {
      expect(sanitizeReturnTo("/app")).toBe("/app");
      expect(
        sanitizeReturnTo("/app/report-card?classId=1&roll=2", "/app"),
      ).toBe("/app/report-card?classId=1&roll=2");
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
        marks: { বাংলা: null },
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
        marks: { বাংলা: 95 },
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

  describe("4. Output encoding, non-mangling validation & CSP logo checks", () => {
    it("normalizes text without mangling valid punctuation or math expressions", () => {
      expect(normalizeAndValidateText("মোঃ কামরুল হাসান")).toBe(
        "মোঃ কামরুল হাসান",
      );
      expect(normalizeAndValidateText("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়")).toBe(
        "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      );
      expect(normalizeAndValidateText("রোল: ১২, ক্লাস: ৫")).toBe(
        "রোল: ১২, ক্লাস: ৫",
      );
      expect(normalizeAndValidateText("a < b > c")).toBe("a < b > c");
      expect(normalizeAndValidateText("Bio-data: 2026")).toBe("Bio-data: 2026");
      expect(normalizeAndValidateText("hello\x00world")).toBe("helloworld");
      expect(normalizeAndValidateText({ bad: true })).toBe("");
    });

    it("encodes dangerous HTML metacharacters cleanly on output", () => {
      expect(escapeHtml("<script>alert('XSS')</script>")).toBe(
        "&lt;script&gt;alert(&#39;XSS&#39;)&lt;&#x2F;script&gt;",
      );
      expect(escapeHtml('<img src="x" onerror=alert(1)>')).toBe(
        "&lt;img src=&quot;x&quot; onerror=alert(1)&gt;",
      );
      expect(escapeHtml("রোল & নাম")).toBe("রোল &amp; নাম");
    });

    it("enforces CSP-safe raster data: URLs for logoUrl and rejects external/SVG/oversized URLs", () => {
      const tinyPng =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
      expect(validateLogoDataUrl(tinyPng)).toBe(tinyPng);
      expect(validateLogoDataUrl("https://evil.com/logo.png")).toBeUndefined();
      expect(validateLogoDataUrl("javascript:alert(1)")).toBeUndefined();
      expect(
        validateLogoDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
      ).toBeUndefined();
      expect(
        validateLogoDataUrl("data:image/png;base64," + "A".repeat(150_000)),
      ).toBeUndefined();
    });

    it("preserves CSV/JSON text safely without corrupting imported strings", async () => {
      const csvData = `Class,Roll,Name,Guardian,Village\n1,1,"সুমন <প্রথম>","Bio-data: পিতা","গ্রাম"`;
      const file = new File([csvData], "names.csv", { type: "text/csv" });
      const result = await importCsvFile(file);
      expect(result.students[0]?.name).toBe("সুমন <প্রথম>");
      expect(result.students[0]?.guardian).toBe("Bio-data: পিতা");

      const jsonData = JSON.stringify([
        {
          classId: 1,
          roll: 1,
          name: "আরিফ",
          guardian: "মা",
        },
      ]);
      const jsonFile = new File([jsonData], "students.json", {
        type: "application/json",
      });
      const jsonResult = await importJsonFile(jsonFile);
      expect(jsonResult.students[0]?.name).toBe("আরিফ");
      expect(jsonResult.students[0]?.guardian).toBe("মা");
    });
  });

  describe("5. WebCrypto PBKDF2 v2 Password Hashing & Migration", () => {
    it("derives key using PBKDF2 v2 with per-user random salt and documented iterations", async () => {
      const hash1 = await hashPassword("securePassword123");
      const hash2 = await hashPassword("securePassword123");
      expect(hash1.startsWith("pbkdf2$v2$210000$")).toBe(true);
      expect(hash1).not.toBe(hash2);
      expect(
        (await verifyPassword("securePassword123", "t@s.bd", hash1)).valid,
      ).toBe(true);
      expect(
        (await verifyPassword("securePassword123", "t@s.bd", hash2)).valid,
      ).toBe(true);
    });

    it("verifies and upgrades legacy SHA-256, v1 PBKDF2, and FNV-1a hashes to PBKDF2 v2 on login", async () => {
      await db.users.clear();
      const email = "legacy-user@bejkhonda.edu.bd";
      const legacyPassword = "myOldPassword";

      // 1. Legacy SHA-256 hash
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

      const verification = await verifyPassword(
        legacyPassword,
        email,
        legacyHex,
      );
      expect(verification.valid).toBe(true);
      expect(verification.needsUpgrade).toBe(true);

      // Sign-in with the legacy password must succeed and upgrade to PBKDF2 v2
      const { user } = await signInLocal(email, legacyPassword);
      expect(user.email).toBe(email);

      const updatedUser = await db.users.get("legacy-uid-1");
      expect(updatedUser?.passwordHash.startsWith("pbkdf2$v2$")).toBe(true);

      // Subsequent sign-in uses the upgraded PBKDF2 v2 hash
      const { user: user2 } = await signInLocal(email, legacyPassword);
      expect(user2.email).toBe(email);

      // 2. Legacy FNV-1a hash migrates seamlessly on login
      const fnvEmail = "fnv-user@bejkhonda.edu.bd";
      const fnvInput = `${fnvEmail}::${legacyPassword}`;
      let h1 = 0x811c9dc5;
      let h2 = 0x01000193;
      for (let i = 0; i < fnvInput.length; i++) {
        h1 = Math.imul(h1 ^ fnvInput.charCodeAt(i), 0x01000193) >>> 0;
        h2 = Math.imul(h2 + fnvInput.charCodeAt(i), 0x811c9dc5) >>> 0;
      }
      const fnvHash = `fnv1a-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
      await db.users.put({
        id: "legacy-fnv-1",
        email: fnvEmail,
        fullName: "FNV শিক্ষক",
        passwordHash: fnvHash,
        role: "teacher",
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await signInLocal(fnvEmail, legacyPassword);
      const upgradedFnv = await db.users.get("legacy-fnv-1");
      expect(upgradedFnv?.passwordHash.startsWith("pbkdf2$v2$210000$")).toBe(
        true,
      );

      // 3. Legacy v1 deterministic-salt PBKDF2 hash migrates on login
      const v1Email = "v1-user@bejkhonda.edu.bd";
      const keyMaterial = await crypto.subtle.importKey(
        "raw",
        enc.encode(legacyPassword),
        "PBKDF2",
        false,
        ["deriveBits"],
      );
      const v1Bits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: enc.encode(v1Email),
          iterations: 100000,
          hash: "SHA-256",
        },
        keyMaterial,
        256,
      );
      const v1Hex = Array.from(new Uint8Array(v1Bits))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      await db.users.put({
        id: "legacy-v1-1",
        email: v1Email,
        fullName: "V1 শিক্ষক",
        passwordHash: `pbkdf2$100000$${v1Hex}`,
        role: "teacher",
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await signInLocal(v1Email, legacyPassword);
      const upgradedV1 = await db.users.get("legacy-v1-1");
      expect(upgradedV1?.passwordHash.startsWith("pbkdf2$v2$210000$")).toBe(
        true,
      );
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

      const expired = isSessionExpired(
        oldSession,
        updatedUser?.passwordChangedAt,
      );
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

      // Bengali numerals (০-৯) must normalize cleanly to ASCII digits
      const linkBn = buildWhatsAppLink("০১৭১২-৩৪৫৬৭৮", "বার্তা");
      expect(linkBn).toBe(
        `https://wa.me/8801712345678?text=${encodeURIComponent("বার্তা")}`,
      );
      const linkBnCountry = buildWhatsAppLink("+৮৮০১৮১২৩৪৫৬৭৮", "বার্তা");
      expect(linkBnCountry).toContain("https://wa.me/8801812345678?text=");
    });

    it("rejects invalid Bangladeshi numbers with an error", () => {
      expect(() => buildWhatsAppLink("12345", "test")).toThrow(
        "১১ ডিজিট হতে হবে",
      );
      expect(() => buildWhatsAppLink("01012345678", "test")).toThrow(
        "অকার্যকর অপারেটর কোড",
      );
      expect(() => buildWhatsAppLink("javascript:alert(1)", "test")).toThrow();
      expect(() => buildWhatsAppLink("", "test")).toThrow(
        "ফোন নম্বর দেওয়া হয়নি",
      );
    });
  });

  describe("8. Prototype-pollution defense", () => {
    it("detects prototype pollution keys via containsPrototypePollution", () => {
      expect(
        containsPrototypePollution(JSON.parse('{"__proto__": {"evil": true}}')),
      ).toBe(true);
      expect(containsPrototypePollution({ constructor: "bad" })).toBe(true);
      expect(containsPrototypePollution({ nested: { prototype: {} } })).toBe(
        true,
      );
      expect(containsPrototypePollution({ safeKey: "safeValue" })).toBe(false);
    });

    it("rejects backup files containing prototype pollution keys", async () => {
      const pollutedBackup = JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        students: [
          JSON.parse(
            '{"__proto__": {"polluted": true}, "name": "Hack", "classId": 1, "roll": 1, "marks": {}}',
          ),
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
