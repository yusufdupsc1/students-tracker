import { describe, expect, it } from "vitest";
import {
  canonicalizeSyncValue,
  FLN_DIFF_FIELDS,
  recordsMatchFields,
} from "./syncSnapshotHelpers";

describe("syncSnapshotHelpers", () => {
  it("canonicalizes empty strings, undefined, NaN, and key order deterministically", () => {
    expect(canonicalizeSyncValue("")).toBeNull();
    expect(canonicalizeSyncValue(undefined)).toBeNull();
    expect(canonicalizeSyncValue(Number.NaN)).toBeNull();
    expect(canonicalizeSyncValue({ b: 2, a: 1, empty: null })).toEqual({
      a: 1,
      b: 2,
    });
    expect(canonicalizeSyncValue({ a: null, b: "" })).toBeNull();
  });

  it("matches FLN records ignoring cleared null scores vs missing keys", () => {
    const local = {
      studentId: "s1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: null, bn_2: 10 },
    };
    const remote = {
      studentId: "s1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_2: 10 },
    };
    expect(recordsMatchFields(local, remote, FLN_DIFF_FIELDS)).toBe(true);
    expect(
      recordsMatchFields(
        local,
        { ...remote, deletedAt: "2026-12-30" },
        FLN_DIFF_FIELDS,
      ),
    ).toBe(false);
  });
});
