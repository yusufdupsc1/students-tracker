import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useDbFallbackTimeout } from "./useDbFallbackTimeout";

describe("useDbFallbackTimeout", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns false initially and flips to true after timeoutMs", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useDbFallbackTimeout(1500));

    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1499);
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
  });

  it("clears its timer cleanly on unmount", () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(globalThis, "clearTimeout");
    const { unmount } = renderHook(() => useDbFallbackTimeout(2500));

    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });
});
