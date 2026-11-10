import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { z } from "zod";
import {
  AppError,
  AuthzError,
  ConflictError,
  FatalError,
  NotFoundError,
  TransientError,
  ValidationError,
  isAppError,
  normalizeToAppError,
  serializeAppError,
  withServiceErrorBoundary,
} from "./errors";
import {
  ConflictError as DomainConflictError,
  InvariantError,
} from "../domain/result";
import {
  clearErrorEvents,
  getRecentErrorEvents,
  installGlobalErrorHandlers,
  reportError,
  subscribeErrorEvents,
} from "./errorReporter";
import {
  BackupTimestampSchema,
  parseAppSearchParams,
  parseBackupJsonBoundary,
  parseSupabaseErrorBody,
  parseSupabasePushResponse,
  parseSupabaseRemoteRows,
  readValidatedStorageValue,
  validateEnvVars,
  validateUploadFileBoundary,
} from "./boundarySchemas";

describe("error taxonomy, global reporter, and boundary schemas", () => {
  beforeEach(() => {
    clearErrorEvents();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("AppError taxonomy", () => {
    it("instantiates all 6 error classes with code, bilingual userMessage, and sanitized context", () => {
      const errors = [
        new ValidationError({
          code: "V_1",
          userMessage: { bn: "অবৈধ ইনপুট", en: "Invalid input" },
          context: { field: "roll", ignored: undefined },
        }),
        new AuthzError({
          code: "A_1",
          userMessage: { bn: "অনুমতি নেই", en: "Forbidden" },
        }),
        new ConflictError({
          code: "C_1",
          userMessage: { bn: "সংস্করণ দ্বন্দ্ব", en: "Version conflict" },
          context: { expectedVersion: 1, actualVersion: 2 },
        }),
        new TransientError({
          code: "T_1",
          userMessage: { bn: "অস্থায়ী নেটওয়ার্ক সমস্যা", en: "Transient timeout" },
        }),
        new NotFoundError({
          code: "N_1",
          userMessage: { bn: "তথ্য পাওয়া যায়নি", en: "Not found" },
        }),
        new FatalError({
          code: "F_1",
          userMessage: { bn: "সিস্টেম ত্রুটি", en: "Fatal failure" },
        }),
      ] as const;

      expect(errors.map((e) => e.kind)).toEqual([
        "validation",
        "authz",
        "conflict",
        "transient",
        "not_found",
        "fatal",
      ]);

      for (const err of errors) {
        expect(isAppError(err)).toBe(true);
        expect(err).toBeInstanceOf(AppError);
        expect(err.code.length).toBeGreaterThan(0);
        expect(err.userMessage.bn.length).toBeGreaterThan(0);
        expect(err.userMessage.en.length).toBeGreaterThan(0);
      }

      expect(errors[0].context).toEqual({ field: "roll" });
      expect("ignored" in errors[0].context).toBe(false);
    });

    it("preserves domain InvariantError and DomainConflictError interoperability", () => {
      const domainInv = new InvariantError("রোল ভুল", "INVALID_ROLL");
      const domainConf = new DomainConflictError({
        resourceType: "student",
        resourceId: "1_1",
        expectedVersion: 1,
        actualVersion: 3,
      });
      const valErr = new ValidationError({
        code: "VAL_DOMAIN_SUB",
        userMessage: { bn: "ভুল", en: "Invalid" },
      });
      const confErr = new ConflictError({
        code: "CONF_DOMAIN_SUB",
        userMessage: { bn: "দ্বন্দ্ব", en: "Conflict" },
      });

      expect(valErr instanceof InvariantError).toBe(true);
      expect(valErr instanceof AppError).toBe(true);
      expect(confErr instanceof DomainConflictError).toBe(true);
      expect(confErr instanceof AppError).toBe(true);
      expect(normalizeToAppError(domainInv)).toBeInstanceOf(ValidationError);
      expect(normalizeToAppError(domainConf)).toBeInstanceOf(ConflictError);
    });

    it("normalizes unknown, ZodError, QuotaExceededError, and NotFoundError consistently", async () => {
      const zRes = z.object({ roll: z.number() }).safeParse({ roll: "bad" });
      expect(zRes.success).toBe(false);
      if (!zRes.success) {
        const mapped = normalizeToAppError(zRes.error);
        expect(mapped.kind).toBe("validation");
      }

      const quotaErr = new DOMException("Disk full", "QuotaExceededError");
      expect(normalizeToAppError(quotaErr).kind).toBe("transient");

      const verErr = new DOMException("Version mismatch", "VersionError");
      expect(normalizeToAppError(verErr).kind).toBe("fatal");

      const serialized = serializeAppError(new Error("শিক্ষার্থী পাওয়া যায়নি"));
      expect(serialized.kind).toBe("not_found");

      await expect(
        withServiceErrorBoundary("op.test", async () => {
          throw new Error("raw failure");
        }),
      ).rejects.toBeInstanceOf(ValidationError);

      // Cover DomainError, AuthzError shape, network/timeout, constraint, primitive & defaultKind="transient"
      expect(
        ValidationError.fromDomainError(
          {
            code: "INVALID_ROLL",
            messageBn: "রোল ভুল",
            messageEn: "Invalid roll",
            field: "roll",
            details: { roll: 0 },
          },
          { extra: 1 },
        ).context,
      ).toMatchObject({ field: "roll", roll: 0, extra: 1 });

      const authzLike = Object.assign(new Error("Forbidden"), {
        name: "AuthzError",
        code: "FORBIDDEN_ACTION",
      });
      expect(normalizeToAppError(authzLike)).toBeInstanceOf(AuthzError);

      expect(
        normalizeToAppError(new DOMException("Timed out", "TimeoutError")).kind,
      ).toBe("transient");
      expect(
        normalizeToAppError(
          Object.assign(new Error("Net down"), { isNetworkError: true }),
        ).kind,
      ).toBe("transient");
      expect(
        normalizeToAppError(new DOMException("Unique key", "ConstraintError"))
          .kind,
      ).toBe("conflict");
      expect(
        normalizeToAppError(new DOMException("Security", "SecurityError")).kind,
      ).toBe("fatal");
      expect(normalizeToAppError("string-error").kind).toBe("fatal");
      expect(normalizeToAppError(null).kind).toBe("fatal");
      expect(normalizeToAppError(42).kind).toBe("fatal");
      expect(normalizeToAppError(new DOMException("", "AbortError")).kind).toBe(
        "transient",
      );
      expect(
        normalizeToAppError(new DOMException("Bad state", "InvalidStateError"))
          .kind,
      ).toBe("fatal");
      expect(
        normalizeToAppError(new Error(""), {
          defaultKind: "validation",
          userMessage: { bn: "ফাঁকা ত্রুটি", en: "Empty error" },
        }).userMessage.bn,
      ).toBe("ফাঁকা ত্রুটি");
      expect(
        normalizeToAppError(new Error("Temporary hiccup"), {
          defaultKind: "transient",
        }).kind,
      ).toBe("transient");
    });
  });

  describe("errorReporter & global handlers", () => {
    it("redacts sensitive PII context keys and isolates listener failures", () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const received: string[] = [];
      const unsubBad = subscribeErrorEvents(() => {
        throw new Error("broken telemetry sink");
      });
      const unsubGood = subscribeErrorEvents((ev) => {
        received.push(ev.error.code);
      });

      const event = reportError(
        new ValidationError({
          code: "TEST_REDACT",
          userMessage: { bn: "ত্রুটি", en: "Error" },
          context: {
            email: "admin@school.bd",
            password: "secret",
            token: "jwt-123",
            safeField: "visible",
          },
        }),
        "unit.test",
      );

      expect(event.error.context.email).toBe("[REDACTED]");
      expect(event.error.context.password).toBe("[REDACTED]");
      expect(event.error.context.token).toBe("[REDACTED]");
      expect(event.error.context.safeField).toBe("visible");
      expect(received).toEqual(["TEST_REDACT"]);
      expect(warnSpy).toHaveBeenCalled();

      // Also cover nested context redaction, buffer wrap (> 100 events), and duplicate/missing handler calls
      for (let i = 0; i < 105; i++) {
        reportError(
          new NotFoundError({
            code: `NF_${i}`,
            userMessage: { bn: "নেই", en: "Missing" },
            context: { nested: { apiToken: "secret-nested", ok: i } },
          }),
          "buffer.test",
        );
      }
      const tail = getRecentErrorEvents();
      expect(tail).toHaveLength(100);
      expect(
        (tail[tail.length - 1]?.error.context.nested as Record<string, unknown>)
          .apiToken,
      ).toBe("[REDACTED]");

      expect(installGlobalErrorHandlers(undefined)()).toBeUndefined();

      unsubBad();
      unsubGood();
    });

    it("attaches global error and unhandledrejection listeners and records events", () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const listeners = new Map<string, Set<EventListener>>();
      const fakeTarget = {
        addEventListener: (type: string, fn: EventListener) => {
          const set = listeners.get(type) ?? new Set<EventListener>();
          set.add(fn);
          listeners.set(type, set);
        },
        removeEventListener: (type: string, fn: EventListener) => {
          listeners.get(type)?.delete(fn);
        },
      } as Pick<Window, "addEventListener" | "removeEventListener">;

      const cleanup = installGlobalErrorHandlers(fakeTarget);
      const errorListeners = Array.from(listeners.get("error") ?? []);
      const rejListeners = Array.from(
        listeners.get("unhandledrejection") ?? [],
      );
      expect(errorListeners).toHaveLength(1);
      expect(rejListeners).toHaveLength(1);

      const errCb = errorListeners[0];
      const rejCb = rejListeners[0];
      if (!errCb || !rejCb) throw new Error("Expected listeners");

      errCb(
        new ErrorEvent("error", {
          message: "Global script failure",
          error: new FatalError({
            code: "GLOBAL_SCRIPT",
            userMessage: { bn: "স্ক্রিপ্ট ত্রুটি", en: "Script failure" },
          }),
        }),
      );
      rejCb({
        reason: new TransientError({
          code: "UNHANDLED_REJ",
          userMessage: { bn: "অপ্রত্যাশিত রিজেকশন", en: "Unhandled rejection" },
        }),
      } as unknown as PromiseRejectionEvent);

      const events = getRecentErrorEvents();
      expect(events.map((e) => e.source)).toContain("window.error");
      expect(events.map((e) => e.source)).toContain(
        "window.unhandledrejection",
      );
      cleanup();
    });
  });

  describe("Zod boundary validation", () => {
    it("validates env vars, URL search params, and localStorage entries", () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(console, "error").mockImplementation(() => {});

      expect(
        validateEnvVars({
          VITE_SUPABASE_URL: "https://abc.supabase.co/",
          VITE_SUPABASE_ANON_KEY: "anon-secret",
        }),
      ).toEqual({
        supabase: {
          baseUrl: "https://abc.supabase.co",
          anonKey: "anon-secret",
        },
      });

      const validUrlParams = parseAppSearchParams(
        new URLSearchParams("classId=3&term=annual&roll=12&phase=midline"),
      );
      expect(validUrlParams).toEqual({
        classId: 3,
        term: "annual",
        roll: 12,
        phase: "midline",
      });

      // Invalid URL param fails Zod cleanly -> returns {} and logs event
      expect(
        parseAppSearchParams(new URLSearchParams("classId=999&term=bad")),
      ).toEqual({});
      expect(getRecentErrorEvents().length).toBeGreaterThan(0);

      // Env var missing URL when anon key present
      expect(() =>
        validateEnvVars({ VITE_SUPABASE_ANON_KEY: "anon-only" }),
      ).toThrow(ValidationError);

      localStorage.setItem("corrupt-json", "{bad json");
      expect(
        readValidatedStorageValue({
          storage: localStorage,
          key: "corrupt-json",
          schema: BackupTimestampSchema,
          parseAsJson: true,
          source: "test.corrupt",
          removeOnInvalid: true,
        }),
      ).toBeNull();
      expect(localStorage.getItem("corrupt-json")).toBeNull();

      // Undefined/throwing storage edge cases
      expect(
        readValidatedStorageValue({
          storage: undefined,
          key: "any",
          schema: BackupTimestampSchema,
          parseAsJson: false,
          source: "test.undef",
        }),
      ).toBeNull();
      const throwingStorage = {
        getItem: () => {
          throw new Error("storage blocked");
        },
        removeItem: () => {
          throw new Error("remove blocked");
        },
      } as unknown as Storage;
      expect(
        readValidatedStorageValue({
          storage: throwingStorage,
          key: "k",
          schema: BackupTimestampSchema,
          parseAsJson: false,
          source: "test.throws",
        }),
      ).toBeNull();

      expect(() =>
        validateUploadFileBoundary(
          { name: "huge.xlsx", size: 99 * 1024 * 1024 },
          { allowedExtensions: [".xlsx"], maxBytes: 1024 },
        ),
      ).toThrow(ValidationError);
      expect(() =>
        validateUploadFileBoundary(
          { name: "ok.xlsx", size: 256 },
          { allowedExtensions: [".xlsx"], maxBytes: 1024 },
        ),
      ).not.toThrow();

      localStorage.setItem("bad-ts", "not-a-date");
      expect(
        readValidatedStorageValue({
          storage: localStorage,
          key: "bad-ts",
          schema: BackupTimestampSchema,
          parseAsJson: false,
          source: "test",
          removeOnInvalid: true,
        }),
      ).toBeNull();
      expect(localStorage.getItem("bad-ts")).toBeNull();
    });

    it("validates upload file metadata, backup JSON, and Supabase sync responses", () => {
      expect(() =>
        validateUploadFileBoundary(
          { name: "empty.csv", size: 0 },
          { allowedExtensions: [".csv"] },
        ),
      ).toThrow(ValidationError);
      expect(() =>
        validateUploadFileBoundary(
          { name: "malware.exe", size: 128 },
          { allowedExtensions: [".csv", ".xlsx"] },
        ),
      ).toThrow(ValidationError);

      expect(() => parseBackupJsonBoundary('{"version": 99}')).toThrow(
        ValidationError,
      );
      expect(
        parseBackupJsonBoundary(
          JSON.stringify({
            version: 2,
            exportedAt: "2026-01-01T00:00:00Z",
          }),
        ).version,
      ).toBe(2);

      expect(
        parseSupabasePushResponse({ applied: true, serverVersion: 4 }),
      ).toEqual({ applied: true, serverVersion: 4, serverRecord: undefined });
      expect(() => parseSupabasePushResponse("corrupt")).toThrow(
        ValidationError,
      );

      expect(
        parseSupabaseRemoteRows([{ id: "row-1", version: 2 }]),
      ).toHaveLength(1);
      expect(() => parseSupabaseRemoteRows([{ bad: true }])).toThrow(
        ValidationError,
      );

      expect(parseSupabaseErrorBody({ message: "denied" }).message).toBe(
        "denied",
      );
      expect(
        parseSupabaseErrorBody({
          code: "42501",
          details: null,
          hint: null,
          message: "permission denied for schema app",
        }),
      ).toMatchObject({
        code: "42501",
        message: "permission denied for schema app",
      });
      expect(parseSupabaseErrorBody("non-object")).toEqual({});
    });
  });
});
