import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLogEvents,
  getLogLevel,
  getRecentLogEvents,
  logger,
  redactLogContext,
  redactLogValue,
  scrubPiiFromString,
  setLogLevel,
  subscribeLogEvents,
} from "./logger";

describe("Structured PII-redacted logger", () => {
  beforeEach(() => {
    clearLogEvents();
    setLogLevel("info");
    vi.spyOn(console, "debug").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    setLogLevel("info");
    vi.restoreAllMocks();
  });

  it("redacts student names, phones, emails, marks, credentials, and nested arrays/objects", () => {
    const clean = redactLogContext({
      opId: "op-123",
      actorId: "teacher-1",
      schoolId: "school-a",
      operation: "saveMarks",
      name: "রহিম উদ্দিন",
      studentName: "করিম",
      phone: "01712345678",
      guardianPhone: "+8801812345678",
      email: "teacher@school.bd",
      marks: { বাংলা: 88, গণিত: 92 },
      scores: [4, 5],
      nested: [{ score: 45, village: "বেজখণ্ড", safeId: "stu-1" }],
      deep: { l1: { l2: { l3: { l4: { tag: "too-deep" } } } } },
      apiToken: "jwt-secret",
      freeText: "Call 01712345678 or mail test@example.com",
      fnVal: () => 1,
    });

    expect(clean.opId).toBe("op-123");
    expect(clean.actorId).toBe("teacher-1");
    expect(clean.schoolId).toBe("school-a");
    expect(clean.name).toBe("[REDACTED]");
    expect(clean.studentName).toBe("[REDACTED]");
    expect(clean.phone).toBe("[REDACTED]");
    expect(clean.guardianPhone).toBe("[REDACTED]");
    expect(clean.email).toBe("[REDACTED]");
    expect(clean.marks).toBe("[REDACTED]");
    expect(clean.scores).toBe("[REDACTED]");
    expect(clean.apiToken).toBe("[REDACTED]");
    expect(clean.nested).toEqual([
      { score: "[REDACTED]", village: "[REDACTED]", safeId: "stu-1" },
    ]);
    expect(
      (
        (
          (
            (clean.deep as Record<string, unknown>).l1 as Record<
              string,
              unknown
            >
          ).l2 as Record<string, unknown>
        ).l3 as Record<string, unknown>
      ).l4,
    ).toBe("[TRUNCATED]");
    expect(clean.freeText).toBe(
      "Call [REDACTED_PHONE] or mail [REDACTED_EMAIL]",
    );
    expect(clean.fnVal).toContain("=>");
    expect(scrubPiiFromString("+8801911223344 a@b.co")).toBe(
      "[REDACTED_PHONE] [REDACTED_EMAIL]",
    );
    expect(redactLogValue("", null)).toBeNull();
    expect(redactLogValue("", undefined)).toBeUndefined();
    expect(redactLogValue("count", 5)).toBe(5);
  });

  it("respects log levels, keeps bounded ring buffer, and notifies subscribers safely", () => {
    expect(getLogLevel()).toBe("info");
    expect(logger.debug("ignored.debug", { count: 1 })).toBeNull();

    setLogLevel("debug");
    expect(getLogLevel()).toBe("debug");
    const dbg = logger.debug("sync.probe", { schoolId: "s-1", count: 2 });
    expect(dbg?.level).toBe("debug");

    const seen: string[] = [];
    const unsubBad = subscribeLogEvents(() => {
      throw new Error("bad phone 01712345678");
    });
    const unsubGood = subscribeLogEvents((ev) => seen.push(ev.event));

    logger.warn("sync.retry", { opId: "op-w", attempts: 2 });
    logger.error("sync.dead", { opId: "op-e", errorCode: "BAD_REQ" });

    expect(seen).toEqual(["sync.retry", "sync.dead"]);

    for (let i = 0; i < 205; i += 1) {
      logger.info("bulk.tick", { count: i });
    }
    expect(getRecentLogEvents()).toHaveLength(200);

    unsubBad();
    unsubGood();
  });
});
