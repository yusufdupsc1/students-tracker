import { beforeEach, describe, expect, it } from "vitest";
import {
  deleteIssuedDocument,
  getNextDocumentSerial,
  loadIssuedDocuments,
  recordIssuedDocument,
} from "./issuedDocuments";
import {
  isRecentSearches,
  isThemePreference,
  parseAppSearchParams,
  parseJsonBoundary,
  validateEnvVars,
} from "./lightweightParsers";
import {
  safeGetItem,
  safeGetJson,
  safeRemoveItem,
  safeSetItem,
  safeSetJson,
  STORAGE_KEYS,
} from "./safeStorage";

describe("Sprint 2 — safeStorage, lightweightParsers & Official Issue Register", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("safeStorage handles reads, writes, JSON round-trips, and throwing Storage safely", () => {
    expect(safeSetItem(STORAGE_KEYS.THEME, "dark")).toBe(true);
    expect(safeGetItem(STORAGE_KEYS.THEME)).toBe("dark");
    expect(safeSetJson("k-json", { ok: true, count: 3 })).toBe(true);
    expect(safeGetJson("k-json", { ok: false, count: 0 })).toEqual({
      ok: true,
      count: 3,
    });
    expect(safeRemoveItem("k-json")).toBe(true);
    expect(safeGetItem("k-json")).toBeNull();

    const brokenStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    } as unknown as Storage;

    expect(safeGetItem("x", brokenStorage)).toBeNull();
    expect(safeSetItem("x", "1", brokenStorage)).toBe(false);
    expect(safeRemoveItem("x", brokenStorage)).toBe(false);
  });

  it("lightweightParsers validates URL params, JSON, env vars, and storage types without Zod", () => {
    const parsed = parseAppSearchParams(
      new URLSearchParams("classId=3&term=annual&roll=12&studentId=3_12"),
    );
    expect(parsed).toEqual({
      classId: 3,
      term: "annual",
      roll: 12,
      studentId: "3_12",
    });
    expect(parseAppSearchParams(new URLSearchParams("classId=99"))).toEqual({});
    expect(parseJsonBoundary('{"a":1}')).toEqual({ a: 1 });
    expect(() => parseJsonBoundary("{bad")).toThrow();
    expect(validateEnvVars({})).toEqual({ supabase: null });
    expect(
      validateEnvVars({
        VITE_SUPABASE_URL: "https://demo.supabase.co/",
        VITE_SUPABASE_ANON_KEY: "anon-key",
      }),
    ).toEqual({
      supabase: { baseUrl: "https://demo.supabase.co", anonKey: "anon-key" },
    });
    expect(isThemePreference("dark")).toBe(true);
    expect(isThemePreference("neon")).toBe(false);
    expect(isRecentSearches(["মেঘনা", "রোল ১"])).toBe(true);
    expect(isRecentSearches([123])).toBe(false);
  });

  it("issuedDocuments generates collision-free serials, persists records, and supports deletion", () => {
    const firstSerial = getNextDocumentSerial("tc", "2026", 1, 1);
    expect(firstSerial).toBe("TC-2026-101");

    const saved = recordIssuedDocument({
      type: "tc",
      serialNo: firstSerial,
      studentId: "1_1",
      studentName: "মেঘনা",
      classId: 1,
      className: "প্রথম",
      roll: 1,
      issueDate: "2026-12-26",
      summary: "বাসস্থান পরিবর্তন",
    });

    expect(loadIssuedDocuments()).toHaveLength(1);
    const secondSerial = getNextDocumentSerial("tc", "2026", 1, 1);
    expect(secondSerial).not.toBe(firstSerial);

    const afterDelete = deleteIssuedDocument(saved.id);
    expect(afterDelete).toHaveLength(0);
    expect(loadIssuedDocuments()).toHaveLength(0);
  });
});
