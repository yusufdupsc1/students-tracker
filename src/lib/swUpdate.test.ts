import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SW_JUST_UPDATED_TTL_MS,
  SW_UPDATE_SNOOZE_MS,
  clearPendingSwUpdate,
  consumeSwJustUpdated,
  getPendingSwUpdate,
  isSwUpdateSnoozed,
  markSwJustUpdated,
  notifySwNeedRefresh,
  resetSwUpdateStateForTests,
  snoozeSwUpdate,
} from "./swUpdate";

describe("swUpdate state bridge", () => {
  afterEach(() => {
    resetSwUpdateStateForTests();
  });

  it("buffers a pending update callback before React mounts and clears it on demand", () => {
    expect(getPendingSwUpdate()).toBeNull();
    const update = vi.fn();
    notifySwNeedRefresh(update);
    expect(getPendingSwUpdate()).toBe(update);

    clearPendingSwUpdate();
    expect(getPendingSwUpdate()).toBeNull();
  });

  it("snoozes repeated prompts for the configured duration and expires cleanly", () => {
    const start = 1_700_000_000_000;
    expect(isSwUpdateSnoozed(start)).toBe(false);

    snoozeSwUpdate(SW_UPDATE_SNOOZE_MS, start);
    expect(isSwUpdateSnoozed(start + 1000)).toBe(true);
    expect(isSwUpdateSnoozed(start + SW_UPDATE_SNOOZE_MS - 1)).toBe(true);
    expect(isSwUpdateSnoozed(start + SW_UPDATE_SNOOZE_MS)).toBe(false);
  });

  it("consumes the post-reload update-complete flag once within TTL and expires after", () => {
    const start = 1_700_000_000_000;
    expect(consumeSwJustUpdated(start)).toBe(false);

    markSwJustUpdated(start);
    expect(consumeSwJustUpdated(start + 1500)).toBe(true);
    // Second read must return false (consumed once).
    expect(consumeSwJustUpdated(start + 2000)).toBe(false);

    // Expired flag beyond TTL must return false.
    markSwJustUpdated(start);
    expect(consumeSwJustUpdated(start + SW_JUST_UPDATED_TTL_MS + 1)).toBe(
      false,
    );
  });
});
