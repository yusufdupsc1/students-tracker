#!/usr/bin/env node
/**
 * seed-reset.mjs — Resets generated seed artifacts cleanly.
 *
 * Usage:
 *   npm run seed:reset                 # restores tracked src/data/seed.json from HEAD & clears dist/
 *   npm run seed:reset -- --from-xlsx  # regenerates src/data/seed.json from root workbook
 */
import { execFileSync } from "node:child_process";
import { rmSync, existsSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const SEED_JSON = resolve(ROOT, "src/data/seed.json");
const DIST_DIR = resolve(ROOT, "dist");

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(
    "Usage: npm run seed:reset [-- --from-xlsx]\n\nResets src/data/seed.json (or regenerates from root workbook) and clears dist/.",
  );
  process.exit(0);
}

const fromXlsx = process.argv.includes("--from-xlsx");

if (fromXlsx) {
  console.log("[seed:reset] Regenerating src/data/seed.json from workbook...");
  execFileSync("node", ["scripts/seed-from-xlsx.mjs", "--allow-real-seed"], {
    cwd: ROOT,
    stdio: "inherit",
  });
} else {
  console.log("[seed:reset] Restoring src/data/seed.json from git HEAD...");
  const baseline = execFileSync("git", ["show", "HEAD:src/data/seed.json"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  writeFileSync(SEED_JSON, baseline, "utf8");
  if (!existsSync(SEED_JSON)) {
    throw new Error("Failed to restore src/data/seed.json");
  }
}

if (existsSync(DIST_DIR)) {
  rmSync(DIST_DIR, { recursive: true, force: true });
  console.log("[seed:reset] Removed stale dist/ output.");
}

console.log(
  "[seed:reset] Done. Note: Browser IndexedDB state is reset in-app via Settings -> Factory Reset or DevTools Site Data.",
);
