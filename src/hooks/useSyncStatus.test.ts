import { describe, expect, it } from "vitest";
import { deriveSyncUiStatus } from "./useSyncStatus";

describe("deriveSyncUiStatus", () => {
  it("reports offline whenever navigator/coordinator online is false", () => {
    expect(
      deriveSyncUiStatus({
        online: false,
        counts: {
          pending: 3,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "closed",
      }),
    ).toBe("offline");
  });

  it("reports error when dead-letter, failed retries, open circuit, or conflicts exist while online", () => {
    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 0,
          inflight: 0,
          failed: 0,
          dead: 1,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "closed",
      }),
    ).toBe("error");

    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 0,
          inflight: 0,
          failed: 1,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "closed",
      }),
    ).toBe("error");

    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 0,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 1,
        circuitState: "closed",
      }),
    ).toBe("error");

    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 0,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "open",
      }),
    ).toBe("error");
  });

  it("reports pending when items are queued or inflight and no errors", () => {
    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 2,
          inflight: 1,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "closed",
      }),
    ).toBe("pending");
  });

  it("reports synced when queue is drained and online", () => {
    expect(
      deriveSyncUiStatus({
        online: true,
        counts: {
          pending: 0,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        },
        conflictCount: 0,
        circuitState: "closed",
      }),
    ).toBe("synced");
  });
});
