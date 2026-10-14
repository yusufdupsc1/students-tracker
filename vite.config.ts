import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Single source of truth for the app version (package.json). The PWA
// manifest version must never drift from it (was hardcoded '2.1.0').
const pkgVersion =
  (
    JSON.parse(
      readFileSync(new URL("./package.json", import.meta.url), "utf8"),
    ) as { version?: string }
  ).version ?? "0.0.0";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      // 'prompt': a new SW waits until the user confirms the update — never
      // swap hashed chunks under an in-progress data-entry session.
      registerType: "prompt",
      injectRegister: false,
      // Fonts are runtime-cached by sw.ts, not precached (first-install size).
      includeAssets: ["icons/*", "favicon.ico", "favicon.svg"],
      manifest: {
        name: "BD Primary School Tracker",
        short_name: "প্রাথমিক শিক্ষা",
        description:
          "Offline-first student result, FLN, MTR, attendance & official certificate suite for Bangladesh Government Primary Schools",
        version: pkgVersion,
        theme_color: "#047857",
        background_color: "#ffffff",
        display: "standalone",
        orientation: "portrait",
        id: "/",
        start_url: "/app",
        scope: "/",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-512-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
      injectManifest: {
        // Precache the app SHELL only (HTML + manifest + icons). All JS/CSS/
        // font chunks are hashed/immutable and runtime-cached CacheFirst by
        // sw.ts on first use — precaching every lazy chunk defeated route
        // code-splitting and cost ~2.3MB on first install.
        globPatterns: ["**/*.{html,webmanifest,png,svg,ico}"],
        globIgnores: ["**/sw.js", "**/registerSW.js"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  preview: {
    port: 4173,
    host: "0.0.0.0",
    strictPort: true,
  },
  server: {
    port: 5173,
    host: "0.0.0.0",
    // Allow cloud IDE / sandbox preview proxies (dev only — no effect on build)
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy/independent vendors so they cache separately and the
        // on-demand chunks (recharts, xlsx) never bloat the initial load.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (
            id.includes("recharts") ||
            id.includes("/d3-") ||
            id.includes("victory-vendor")
          )
            return "recharts";
          if (id.includes("xlsx") || id.includes("codepage")) return "xlsx";
          if (id.includes("qrcode")) return "qrcode";
          if (id.includes("dexie")) return "dexie";
          // zod is only reached via lazy boundary validation; keep it out of
          // the vendor chunk that the initial route downloads.
          if (id.includes("/zod/")) return "zod";
          return "vendor";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{js,ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
    // 91 jsdom files run in parallel workers; on low-power ARM (Termux) the 5s
    // default testTimeout expires under contention even though each file passes
    // individually. This is environment headroom, not assertion slack.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      enabled: true,
      provider: "v8",
      reportsDirectory: "./coverage",
      include: ["src/lib/**"],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 80,
        statements: 85,
      },
    },
  },
});
