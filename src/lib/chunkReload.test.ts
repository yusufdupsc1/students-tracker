import { afterEach, describe, expect, it, vi } from "vitest";
import { isChunkLoadError, tryRecoverChunkLoadError } from "./chunkReload";

describe("chunkReload", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("detects Vite dynamic import chunk load errors", () => {
    expect(
      isChunkLoadError(
        new TypeError(
          "Failed to fetch dynamically imported module: https://bdgps.vercel.app/assets/Landing-Dkb30UaX.js",
        ),
      ),
    ).toBe(true);
    expect(isChunkLoadError("Importing a module script failed.")).toBe(true);
    expect(
      isChunkLoadError({
        name: "ChunkLoadError",
        message: "Loading chunk 42 failed.",
      }),
    ).toBe(true);
    expect(
      isChunkLoadError({
        userMessage: "পৃষ্ঠাটি লোড করা যায়নি",
        technicalMessage: "Unable to preload CSS for /assets/app.css",
      }),
    ).toBe(true);
  });

  it("ignores unrelated runtime errors", () => {
    expect(isChunkLoadError(new Error("Network timeout"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });

  it("returns false for non-chunk errors or when window is unavailable", () => {
    expect(tryRecoverChunkLoadError(new Error("Regular error"))).toBe(false);
    vi.stubGlobal("window", undefined);
    expect(
      tryRecoverChunkLoadError(
        new TypeError("Failed to fetch dynamically imported module: /a.js"),
      ),
    ).toBe(false);
  });

  it("reloads once and enforces the 30s cooldown guard", () => {
    const store = new Map<string, string>();
    const reload = vi.fn();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      location: { reload },
    });

    const err = new TypeError(
      "Failed to fetch dynamically imported module: https://bdgps.vercel.app/assets/Landing-Dkb30UaX.js",
    );

    expect(tryRecoverChunkLoadError(err)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Immediate second attempt within 30s cooldown must not reload again
    expect(tryRecoverChunkLoadError(err)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("clears Cache Storage entries before reloading when caches API exists", async () => {
    const store = new Map<string, string>();
    const reload = vi.fn();
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      caches: {
        keys: vi.fn().mockResolvedValue(["workbox-precache-v2"]),
        delete: deleteCache,
      },
      location: { reload },
    });

    const err = new TypeError("Failed to fetch dynamically imported module");
    expect(tryRecoverChunkLoadError(err)).toBe(true);

    await vi.waitFor(() => {
      expect(deleteCache).toHaveBeenCalledWith("workbox-precache-v2");
      expect(reload).toHaveBeenCalledTimes(1);
    });
  });
});
