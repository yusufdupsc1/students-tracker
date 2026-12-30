#!/usr/bin/env node
/**
 * verify-no-pii.mjs — Production Build & Workbox Precache PII Guard
 *
 * Scans every generated file in dist/ (including JS chunks, assets, index.html,
 * and Workbox sw.js / sw.mjs) to ensure:
 * 1. Legacy 7-skill FLN label keys from real-data exports do not appear.
 * 2. When PII_DENYLIST_FILE (or PII_DENYLIST_PATH) points to a denylist file
 *    stored OUTSIDE the repository, zero denylist tokens appear anywhere in dist/.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

if (!fs.existsSync(distDir)) {
  console.error("❌ dist/ directory not found. Run 'npm run build' first.");
  process.exit(1);
}

const SCANNABLE_EXTS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".html",
  ".css",
  ".json",
  ".webmanifest",
  ".txt",
]);

function collectFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (SCANNABLE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

const LEGACY_SEVEN_SKILL_MARKERS = [
  "নন-ওয়ার্ড/ডিকোডিং",
  "বেজখন্ড", "বেজখণ্ড",
];

const denylistPath =
  process.env.PII_DENYLIST_FILE || process.env.PII_DENYLIST_PATH || "";
const requireDenylist = process.env.REQUIRE_PII_DENYLIST === "1";

let denylistTokens = [];
if (denylistPath) {
  const resolved = path.resolve(denylistPath);
  if (!fs.existsSync(resolved)) {
    console.error(`❌ PII_DENYLIST_FILE not found: ${resolved}`);
    process.exit(1);
  }
  // Ensure denylist file is kept out of the repository tree
  const rel = path.relative(rootDir, resolved);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    console.error(
      `❌ PII_DENYLIST_FILE must live OUTSIDE the repo tree (got ${rel}).`,
    );
    process.exit(1);
  }
  denylistTokens = fs
    .readFileSync(resolved, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
} else if (requireDenylist) {
  console.error("❌ REQUIRE_PII_DENYLIST=1 but PII_DENYLIST_FILE is not set.");
  process.exit(1);
}

const files = collectFiles(distDir);
const violations = [];

for (const filePath of files) {
  const relFile = path.relative(rootDir, filePath);
  const content = fs.readFileSync(filePath, "utf8");

  for (const marker of LEGACY_SEVEN_SKILL_MARKERS) {
    if (relFile.includes("seed") && content.includes(marker)) {
      violations.push({
        file: relFile,
        reason: `Legacy real-seed marker "${marker}" found in seed bundle`,
      });
    }
  }

  for (const token of denylistTokens) {
    if (content.includes(token)) {
      violations.push({
        file: relFile,
        reason: "Matched denylist PII token (redacted from log)",
      });
      break;
    }
  }
}

const swJsPath = path.join(distDir, "sw.js");
if (!fs.existsSync(swJsPath)) {
  violations.push({
    file: "dist/sw.js",
    reason: "Expected Workbox service worker dist/sw.js missing",
  });
}

if (violations.length > 0) {
  console.error(`❌ Build PII scan failed (${violations.length} violation(s)):`);
  for (const v of violations) {
    console.error(`  - ${v.file}: ${v.reason}`);
  }
  process.exit(1);
}

console.log(
  `✅ Build PII scan passed across ${files.length} dist/ files (${denylistTokens.length} denylist tokens checked).`,
);
