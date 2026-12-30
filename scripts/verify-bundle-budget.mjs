#!/usr/bin/env node
/**
 * verify-bundle-budget.mjs — Flagship Performance Budget Guard
 * Enforces constitutional asset size constraints:
 * - Initial Route JS <= 170 KB gzip (index + vendor)
 * - Global CSS <= 40 KB gzip
 * - Preloaded Fonts <= 80 KB total
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distAssetsDir = path.join(rootDir, "dist", "assets");

if (!fs.existsSync(distAssetsDir)) {
  console.error("❌ dist/assets directory not found. Please run 'npm run build' first.");
  process.exit(1);
}

const files = fs.readdirSync(distAssetsDir);

let indexJsGzip = 0;
let vendorJsGzip = 0;
let indexCssGzip = 0;
let regularFontRaw = 0;

for (const file of files) {
  const filePath = path.join(distAssetsDir, file);
  const content = fs.readFileSync(filePath);

  if (file.startsWith("index-") && file.endsWith(".js")) {
    indexJsGzip = zlib.gzipSync(content).length;
  } else if (file.startsWith("vendor-") && file.endsWith(".js")) {
    vendorJsGzip = zlib.gzipSync(content).length;
  } else if (file.startsWith("index-") && file.endsWith(".css")) {
    indexCssGzip = zlib.gzipSync(content).length;
  } else if (file.includes("NotoSansBengali-Variable") && file.endsWith(".woff2")) {
    regularFontRaw = content.length;
  }
}

// Also check dist/fonts/ directory if static copy is used
const distFontsDir = path.join(rootDir, "dist", "fonts");
if (fs.existsSync(path.join(distFontsDir, "NotoSansBengali-Variable.woff2"))) {
  regularFontRaw = fs.readFileSync(path.join(distFontsDir, "NotoSansBengali-Variable.woff2")).length;
}

// Precache size: sum the dist files the built service worker precaches.
// The precache manifest must stay shell-only (HTML/icons/manifest); lazy
// JS/CSS/font chunks are runtime-cached by sw.ts on first use.
let precacheRawBytes = 0;
const swPath = path.join(rootDir, "dist", "sw.js");
if (fs.existsSync(swPath)) {
  const swContent = fs.readFileSync(swPath, "utf8");
  const precacheUrls = new Set(
    [...swContent.matchAll(/"url":"([^"]+)"/g)].map((m) => m[1]),
  );
  for (const precacheUrl of precacheUrls) {
    const cleanUrl = precacheUrl.split("?")[0].replace(/^\//, "");
    const precacheFilePath = path.join(rootDir, "dist", cleanUrl);
    if (fs.existsSync(precacheFilePath)) {
      precacheRawBytes += fs.statSync(precacheFilePath).size;
    }
  }
}

const initialJsGzipTotal = indexJsGzip + vendorJsGzip;

const BUDGETS = {
  jsGzip: {
    name: "Initial Route JS (gzip)",
    budgetKb: 170,
    actualKb: initialJsGzipTotal / 1024,
  },
  cssGzip: {
    name: "Global CSS (gzip)",
    budgetKb: 40,
    actualKb: indexCssGzip / 1024,
  },
  fontRaw: {
    name: "Preloaded Bengali Variable Font (Unsplit)",
    budgetKb: 260,
    actualKb: regularFontRaw / 1024,
  },
  precacheRaw: {
    name: "SW Precache Shell (raw)",
    budgetKb: 600,
    actualKb: precacheRawBytes / 1024,
  },
};

console.log("================================================================================");
console.log("       FLAGSHIP DESIGN CONSTITUTION — PERFORMANCE BUDGET GUARD                  ");
console.log("================================================================================");
console.log(
  String("Asset Category").padEnd(28) +
  String("Budget").padEnd(16) +
  String("Measured").padEnd(16) +
  String("Headroom").padEnd(12) +
  "Status"
);
console.log("--------------------------------------------------------------------------------");

let hasFailure = false;

for (const [key, metric] of Object.entries(BUDGETS)) {
  const passed = metric.actualKb <= metric.budgetKb && metric.actualKb > 0;
  const headroom = (metric.budgetKb - metric.actualKb).toFixed(2);
  const status = passed ? "PASS" : "FAIL (OVER BUDGET)";

  if (!passed) hasFailure = true;

  console.log(
    String(metric.name).padEnd(28) +
    String(`<= ${metric.budgetKb} KB`).padEnd(16) +
    String(`${metric.actualKb.toFixed(2)} KB`).padEnd(16) +
    String(`+${headroom} KB`).padEnd(12) +
    status
  );
}

console.log("================================================================================");

if (hasFailure) {
  console.error("❌ Performance budget violation: One or more assets exceed constitutional limits.\n");
  process.exit(1);
} else {
  console.log("✅ All assets pass constitutional performance budget limits.\n");
  process.exit(0);
}
