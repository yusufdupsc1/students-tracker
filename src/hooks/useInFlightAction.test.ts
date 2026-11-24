import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useInFlightAction, usePrintAction } from "./useInFlightAction";

describe("useInFlightAction", () => {
  it("blocks synchronous rapid double-clicks before React re-renders", async () => {
    let resolvePending: ((value: string) => void) | undefined;
    const action = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolvePending = resolve;
        }),
    );

    const { result } = renderHook(() => useInFlightAction(action));

    let firstPromise!: Promise<string | undefined>;
    let secondPromise!: Promise<string | undefined>;
    let thirdPromise!: Promise<string | undefined>;

    await act(async () => {
      firstPromise = result.current.run();
      secondPromise = result.current.run();
      thirdPromise = result.current.run();
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(result.current.inFlight).toBe(true);
    expect(result.current.isInFlight()).toBe(true);
    expect(await secondPromise).toBeUndefined();
    expect(await thirdPromise).toBeUndefined();

    await act(async () => {
      resolvePending?.("done");
      expect(await firstPromise).toBe("done");
    });

    expect(result.current.inFlight).toBe(false);
    expect(result.current.isInFlight()).toBe(false);

    // Subsequent call after completion runs cleanly
    await act(async () => {
      const nextPromise = result.current.run();
      resolvePending?.("second");
      expect(await nextPromise).toBe("second");
    });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("releases lock cleanly when the underlying action throws", async () => {
    const action = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");

    const { result } = renderHook(() => useInFlightAction(action));

    await act(async () => {
      await expect(result.current.run()).rejects.toThrow("boom");
    });

    expect(result.current.inFlight).toBe(false);
    expect(result.current.isInFlight()).toBe(false);

    await act(async () => {
      expect(await result.current.run()).toBe("ok");
    });
    expect(action).toHaveBeenCalledTimes(2);
  });
});

describe("usePrintAction", () => {
  it("debounces rapid double-click window.print calls", async () => {
    vi.useFakeTimers();
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    try {
      const { result } = renderHook(() => usePrintAction(300));

      act(() => {
        void result.current.run();
        void result.current.run();
        void result.current.run();
      });

      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(result.current.inFlight).toBe(true);

      await act(async () => {
        vi.advanceTimersByTime(350);
      });

      expect(result.current.inFlight).toBe(false);
    } finally {
      printSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
