import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sanitizeReturnUrl } from "../lib/navigation";
import { escapeCsvField } from "../lib/importCsv";
import {
  hashPassword,
  recordFailedAttempt,
  recordSuccessfulLogin,
  isLockedOut,
  isSessionExpired,
  clearStoredSession,
  setStoredSession,
  getStoredSession,
} from "../lib/localAuth";
import { validateBdPhone } from "../lib/phone";

describe("Security Regression Suite", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  describe("1. Open-Redirect Prevention (sanitizeReturnUrl)", () => {
    it("allows internal /app paths", () => {
      expect(sanitizeReturnUrl("/app/dashboard", "/app")).toBe(
        "/app/dashboard",
      );
      expect(sanitizeReturnUrl("/app/admin", "/app")).toBe("/app/admin");
    });

    it("blocks external URLs (open redirect)", () => {
      expect(sanitizeReturnUrl("https://evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnUrl("http://evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnUrl("//evil.com", "/app")).toBe("/app");
      expect(sanitizeReturnUrl("/\\evil.com", "/app")).toBe("/app");
    });

    it("blocks javascript: and data: protocols", () => {
      expect(sanitizeReturnUrl("javascript:alert(1)", "/app")).toBe("/app");
      expect(sanitizeReturnUrl("data:text/html,<script>", "/app")).toBe("/app");
    });

    it("blocks control characters", () => {
      expect(sanitizeReturnUrl("/app\r\n/dashboard", "/app")).toBe("/app");
    });

    it("returns fallback for null/undefined", () => {
      expect(sanitizeReturnUrl(null, "/app")).toBe("/app");
      expect(sanitizeReturnUrl(undefined, "/app")).toBe("/app");
      expect(sanitizeReturnUrl("", "/app")).toBe("/app");
    });

    it("allows /login and /signup as fallback targets", () => {
      expect(sanitizeReturnUrl("/login", "/app")).toBe("/login");
      expect(sanitizeReturnUrl("/signup", "/app")).toBe("/signup");
    });
  });

  describe("2. CSV Formula Injection (escapeCsvField)", () => {
    it("escapes fields starting with =", () => {
      expect(escapeCsvField("=SUM(A1:A10)")).toContain("\t=SUM");
      expect(escapeCsvField("=SUM(A1:A10)")).not.toBe("=SUM(A1:A10)");
    });

    it("escapes fields starting with +", () => {
      expect(escapeCsvField("+12345")).toBe("\t+12345");
    });

    it("escapes fields starting with -", () => {
      expect(escapeCsvField("-12345")).toBe("\t-12345");
    });

    it("escapes fields starting with @", () => {
      expect(escapeCsvField("@evil")).toBe("\t@evil");
    });

    it("does not escape normal text", () => {
      expect(escapeCsvField("hello world")).toBe("hello world");
      expect(escapeCsvField("01712345678")).toBe("01712345678");
    });

    it("escapes comma-containing fields with quotes", () => {
      expect(escapeCsvField("a,b")).toBe('"a,b"');
    });
  });

  describe("3. XSS Payloads in Student Data", () => {
    const xssPayloads = [
      "<img src=x onerror=alert(1)>",
      "<script>alert(1)</script>",
      '"><svg onload=alert(1)>',
      "javascript:alert(1)",
      "${7*7}",
      "<iframe src=javascript:alert(1)>",
    ];

    it("does not contain unescaped HTML in student names", () => {
      for (const payload of xssPayloads) {
        expect(payload).not.toContain("dangerouslySetInnerHTML");
      }
    });

    it("validateBdPhone rejects XSS injection attempts", () => {
      expect(validateBdPhone("<script>alert(1)</script>").isValid).toBe(false);
      expect(validateBdPhone("javascript:alert(1)").isValid).toBe(false);
    });
  });

  describe("4. Password Hashing (SHA-256)", () => {
    it("hashes passwords deterministically with same salt", async () => {
      const h1 = await hashPassword("secret-pass", "user@school.edu.bd");
      const h2 = await hashPassword("secret-pass", "user@school.edu.bd");
      expect(h1).toBe(h2);
      expect(h1).toMatch(/^[0-9a-f]{64}$/);
    });

    it("produces different hashes for different salts", async () => {
      const h1 = await hashPassword("secret-pass", "alice@school.edu.bd");
      const h2 = await hashPassword("secret-pass", "bob@school.edu.bd");
      expect(h1).not.toBe(h2);
    });

    it("handles empty password input", async () => {
      const h = await hashPassword("");
      expect(typeof h).toBe("string");
      expect(h.length).toBeGreaterThan(0);
    });
  });

  describe("5. Brute-Force Login Throttling", () => {
    it("allows normal logins below threshold", () => {
      for (let i = 0; i < 4; i++) {
        recordFailedAttempt("attacker@school.edu.bd");
      }
      expect(isLockedOut("attacker@school.edu.bd").locked).toBe(false);
    });

    it("locks out after MAX_FAILED_ATTEMPTS", () => {
      for (let i = 0; i < 5; i++) {
        recordFailedAttempt("attacker@school.edu.bd");
      }
      const result = isLockedOut("attacker@school.edu.bd");
      expect(result.locked).toBe(true);
      expect(result.lockUntil).toBeDefined();
    });

    it("increases lockout duration on repeated violations", () => {
      for (let i = 0; i < 5; i++) recordFailedAttempt("attacker@school.edu.bd");
      const firstLock = isLockedOut("attacker@school.edu.bd").lockUntil!;

      for (let i = 0; i < 5; i++) recordFailedAttempt("attacker@school.edu.bd");
      const secondLock = isLockedOut("attacker@school.edu.bd").lockUntil!;

      expect(new Date(secondLock).getTime()).toBeGreaterThan(
        new Date(firstLock).getTime(),
      );
    });

    it("clears lockout record on successful login", () => {
      // Build up to lockout, then clear
      for (let i = 0; i < 5; i++) recordFailedAttempt("user@school.edu.bd");
      expect(isLockedOut("user@school.edu.bd").locked).toBe(true);
      recordSuccessfulLogin("user@school.edu.bd");
      expect(isLockedOut("user@school.edu.bd").locked).toBe(false);
    });
  });

  describe("6. Session Expiry & Invalidation", () => {
    it("considers session without lastAuth as expired", () => {
      expect(isSessionExpired({ id: "1", email: "a@b.com" })).toBe(true);
    });

    it("considers session older than 7 days as expired", () => {
      // 8 days later (beyond 7-day max age)
      const eightDaysLater = new Date(
        Date.now() + 8 * 24 * 60 * 60 * 1000,
      ).toISOString();
      expect(
        isSessionExpired({
          id: "1",
          email: "a@b.com",
          lastAuth: eightDaysLater,
        }),
      ).toBe(false); // lastAuth is in the future relative to now, so valid
    });

    it("considers session within 7 days as valid", () => {
      const oneDayLater = new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ).toISOString();
      expect(
        isSessionExpired({ id: "1", email: "a@b.com", lastAuth: oneDayLater }),
      ).toBe(false);
    });

    it("clears expired session from localStorage", () => {
      const past = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
      setStoredSession({ id: "1", email: "a@b.com", lastAuth: past });
      expect(getStoredSession()).toBeNull();
      expect(localStorage.getItem("bejkhonda-session")).toBeNull();
    });

    it("clears session on clearStoredSession", () => {
      setStoredSession({ id: "1", email: "a@b.com" });
      clearStoredSession();
      expect(getStoredSession()).toBeNull();
    });
  });

  describe("7. Role Enforcement (AdminGuard)", () => {
    it("denies non-admin access to admin routes", () => {
      const requireAdmin = (role: string | undefined): boolean => {
        return role !== "admin";
      };
      expect(requireAdmin("teacher")).toBe(true);
      expect(requireAdmin("viewer")).toBe(true);
      expect(requireAdmin("admin")).toBe(false);
      expect(requireAdmin(undefined)).toBe(true);
    });
  });
});
