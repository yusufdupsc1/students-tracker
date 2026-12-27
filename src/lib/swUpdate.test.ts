import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SW_UPDATE_SNOOZE_MS,
  clearPendingSwUpdate,
  getPendingSwUpdate,
  isSwUpdateSnoozed,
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
});
