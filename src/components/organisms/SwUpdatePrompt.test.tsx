import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SwUpdatePrompt } from "./SwUpdatePrompt";
import { notifySwNeedRefresh } from "../../lib/swUpdate";
import * as spreadsheet from "../../lib/spreadsheet";

vi.mock("../../lib/spreadsheet", () => ({
  hasActiveUnsavedWorkGuard: vi.fn(() => false),
}));

const mockedGuard = vi.mocked(spreadsheet.hasActiveUnsavedWorkGuard);

describe("SwUpdatePrompt", () => {
  beforeEach(() => {
    mockedGuard.mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("shows the Bengali update prompt and applies the update on confirm", () => {
    const update = vi.fn();
    render(<SwUpdatePrompt />);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    act(() => notifySwNeedRefresh(update));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "নতুন সংস্করণ পাওয়া গেছে",
    );

    fireEvent.click(screen.getByRole("button", { name: /এখনই আপডেট করুন/ }));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("defers the prompt while an unsaved-work guard is active", () => {
    vi.useFakeTimers();
    mockedGuard.mockReturnValue(true);
    const update = vi.fn();
    render(<SwUpdatePrompt />);

    act(() => notifySwNeedRefresh(update));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    // Guard clears (teacher saved) -> prompt appears on the next poll tick.
    mockedGuard.mockReturnValue(false);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("can be dismissed without applying the update", () => {
    const update = vi.fn();
    render(<SwUpdatePrompt />);
    act(() => notifySwNeedRefresh(update));

    fireEvent.click(screen.getByRole("button", { name: /পরে/ }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
