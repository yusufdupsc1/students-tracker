import { describe, it, expect, vi, afterEach } from "vitest";
import { render, act, cleanup } from "@testing-library/react";
import { useDebouncedCallback } from "./useDebouncedCallback";

describe("useDebouncedCallback", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("supports flush() and cancel()", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    let debounced!: ReturnType<typeof useDebouncedCallback<[string]>>;

    function Harness() {
      debounced = useDebouncedCallback(fn, 500);
      return null;
    }

    render(<Harness />);
    debounced("first");
    debounced("second");
    expect(fn).not.toHaveBeenCalled();

    debounced.cancel();
    vi.advanceTimersByTime(600);
    expect(fn).not.toHaveBeenCalled();

    debounced("third");
    debounced.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("third");

    vi.advanceTimersByTime(600);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("flushes pending callback on unmount, visibilitychange (hidden), and pagehide", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    let debounced!: ReturnType<typeof useDebouncedCallback<[string]>>;

    function Harness() {
      debounced = useDebouncedCallback(fn, 500);
      return null;
    }

    const { unmount } = render(<Harness />);

    debounced("before-hide");
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith("before-hide");

    debounced("before-pagehide");
    window.dispatchEvent(new Event("pagehide"));
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith("before-pagehide");

    debounced("before-unmount");
    act(() => {
      unmount();
    });
    expect(fn).toHaveBeenCalledTimes(3);
    expect(fn).toHaveBeenLastCalledWith("before-unmount");
  });
});
