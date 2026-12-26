import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { SyncConflictRecord, SyncOutboxRecord } from "../../domain";
import { OfflineBanner } from "../molecules/OfflineBanner";
import { SyncStatusModal } from "./SyncStatusModal";

const EMPTY_RUNTIME = {
  online: true,
  draining: false,
  configured: true,
  circuit: {
    state: "closed" as const,
    consecutiveFailures: 0,
    openedAtMs: null,
    nextProbeAtMs: null,
  },
  lastSyncAttemptAt: null,
  lastSyncError: null,
};

describe("Sync telemetry UI components", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("disables manual sync retry button when server endpoint is not configured", () => {
    render(
      <SyncStatusModal
        isOpen
        onClose={vi.fn()}
        status="pending"
        counts={{
          pending: 1,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        }}
        runtime={{
          ...EMPTY_RUNTIME,
          configured: false,
        }}
        deadItems={[]}
        conflicts={[]}
        onRetrySync={vi.fn().mockResolvedValue(undefined)}
        onReplayDead={vi.fn().mockResolvedValue(null)}
        onExportDeadJson={vi.fn().mockResolvedValue("{}")}
        onResolveConflict={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      screen.getByRole("button", { name: "এখনই সিঙ্ক চেষ্টা করুন" }),
    ).toBeDisabled();
  });

  it("shows error telemetry with Retry and Inspect buttons on OfflineBanner when online with dead-letter items", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });

    const onRetry = vi.fn();
    const onInspect = vi.fn();
    render(
      <OfflineBanner
        pendingOutboxCount={1}
        deadLetterCount={2}
        onRetrySync={onRetry}
        onInspectDetails={onInspect}
      />,
    );

    expect(screen.getByText(/সিঙ্ক ত্রুটি: ২টি ডেড-লেটার/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /এখনই সিঙ্ক/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /বিস্তারিত/ }));
    expect(onInspect).toHaveBeenCalledTimes(1);
  });

  it("renders dead-letter inspector, JSON export, replay, and ConflictResolverDialog inside SyncStatusModal", async () => {
    const deadItem: SyncOutboxRecord = {
      opId: "018f4b20-1111-7000-8000-000000000001",
      schoolId: "school",
      actorId: "u1",
      entity: "student",
      entityId: "s-bad",
      operation: "upsert",
      payload: { id: "s-bad" },
      status: "dead",
      attempts: 1,
      nextAttemptAt: 0,
      lastError: "ইনপুট অবৈধ",
      createdAt: "2026-01-01T10:00:00Z",
      updatedAt: "2026-01-01T10:00:00Z",
    };

    const conflict: SyncConflictRecord = {
      id: "c-1",
      schoolId: "school",
      opId: "018f4b20-1111-7000-8000-000000000002",
      entity: "marks",
      entityId: "s-1",
      fieldPath: "termMarks.term1.বাংলা",
      fieldLabelBn: "বাংলা",
      entityNameBn: "রহিম",
      localValue: 82,
      remoteValue: 75,
      localAuthorId: "u1",
      remoteAuthorBn: "প্রধান শিক্ষক",
      localTimestamp: "2026-01-01T10:05:00Z",
      remoteTimestamp: "2026-01-01T10:04:00Z",
      serverVersion: 4,
      remoteRecord: { id: "s-1", version: 4 },
      localPayload: { id: "s-1", marks: { বাংলা: 82 } },
      status: "unresolved",
      createdAt: "2026-01-01T10:05:00Z",
    };

    const onRetrySync = vi.fn().mockResolvedValue(undefined);
    const onReplayDead = vi.fn().mockResolvedValue(deadItem);
    const onExportDeadJson = vi.fn().mockResolvedValue('{"count":1}');
    const onResolveConflict = vi.fn().mockResolvedValue(undefined);

    render(
      <SyncStatusModal
        isOpen
        onClose={vi.fn()}
        status="error"
        counts={{
          pending: 1,
          inflight: 0,
          failed: 0,
          dead: 1,
          unresolvedConflicts: 1,
        }}
        runtime={{
          ...EMPTY_RUNTIME,
          circuit: {
            state: "open",
            consecutiveFailures: 3,
            openedAtMs: 1000,
            nextProbeAtMs: 31000,
          },
          lastSyncError: "সার্ভার ত্রুটি",
        }}
        deadItems={[deadItem]}
        conflicts={[conflict]}
        onRetrySync={onRetrySync}
        onReplayDead={onReplayDead}
        onExportDeadJson={onExportDeadJson}
        onResolveConflict={onResolveConflict}
      />,
    );

    expect(screen.getByText(/সিঙ্ক ত্রুটি/)).toBeInTheDocument();
    expect(screen.getByText(/বিরতিতে \(Open\)/)).toBeInTheDocument();
    expect(screen.getByText(/ইনপুট অবৈধ/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "এখনই সিঙ্ক চেষ্টা করুন" }),
    );
    await waitFor(() => expect(onRetrySync).toHaveBeenCalledTimes(1));

    fireEvent.click(
      screen.getByRole("button", { name: "ডেড-লেটার JSON এক্সপোর্ট" }),
    );
    await waitFor(() => expect(onExportDeadJson).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "রিপ্লে করুন" }));
    await waitFor(() =>
      expect(onReplayDead).toHaveBeenCalledWith(deadItem.opId),
    );

    fireEvent.click(screen.getByRole("button", { name: "সমাধান করুন" }));
    expect(
      screen.getByRole("button", { name: "আমার পরিবর্তন রাখুন" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "আমার পরিবর্তন রাখুন" }));
    await waitFor(() =>
      expect(onResolveConflict).toHaveBeenCalledWith("c-1", "local"),
    );
  });

  it("disables retry when fully synced and applies cooldown after up-to-date cloud check", async () => {
    const onBackfillLocal = vi.fn().mockResolvedValue({
      queuedSchool: 0,
      queuedStudents: 0,
      queuedDependent: 0,
      clearedDead: 0,
      clearedConflicts: 0,
      synced: 0,
      skippedUnchanged: 269,
      alreadyUpToDate: true,
    });

    render(
      <SyncStatusModal
        isOpen
        onClose={vi.fn()}
        status="synced"
        counts={{
          pending: 0,
          inflight: 0,
          failed: 0,
          dead: 0,
          unresolvedConflicts: 0,
        }}
        runtime={EMPTY_RUNTIME}
        deadItems={[]}
        conflicts={[]}
        onRetrySync={vi.fn().mockResolvedValue(undefined)}
        onBackfillLocal={onBackfillLocal}
        onReplayDead={vi.fn().mockResolvedValue(null)}
        onExportDeadJson={vi.fn().mockResolvedValue("{}")}
        onResolveConflict={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      screen.getByRole("button", { name: "সব ডেটা সিঙ্কড ✓" }),
    ).toBeDisabled();

    const verifyBtn = screen.getByRole("button", {
      name: "ক্লাউড মিলিয়ে দেখুন",
    });
    expect(verifyBtn).toBeEnabled();
    fireEvent.click(verifyBtn);

    await waitFor(() => expect(onBackfillLocal).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/কোনো অপ্রয়োজনীয় রাইট হয়নি/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /আপ-টু-ডেট ✓/ })).toBeDisabled();
  });
});
