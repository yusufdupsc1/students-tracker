import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/dom";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Default asyncUtilTimeout is 1s; raise it so waitFor/findBy do not expire
// purely from parallel-worker CPU contention on low-power ARM (Termux).
configure({ asyncUtilTimeout: 30_000 });

afterEach(() => {
  cleanup();
});

// jsdom test environment defaults (skipped when running under @vitest-environment node)
if (typeof window !== "undefined") {
  Object.defineProperty(globalThis, "navigator", {
    value: {
      userAgent: "jsdom",
      storage: {
        persist: async () => true,
        persisted: async () => true,
        estimate: async () => ({ usage: 0, quota: 1000000 }),
      },
    },
    writable: true,
    configurable: true,
  });

  // jsdom does not implement matchMedia; DarkModeToggle reads it on mount.
  window.matchMedia = () => ({
    matches: false,
    media: "",
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });

  // jsdom does not implement URL.createObjectURL/revokeObjectURL
  if (!window.URL.createObjectURL) {
    window.URL.createObjectURL = () => "blob:mock";
  }
  if (!window.URL.revokeObjectURL) {
    window.URL.revokeObjectURL = () => {};
  }
}
