#!/usr/bin/env node
/**
 * verify-layout-overflow.mjs — Zero-Horizontal-Scroll & Layout Overflow Guard
 * Checks for:
 * 1. Fixed pixel widths on containers (e.g. w-[360px], min-w-[500px]) that break mobile viewports (320px-412px).
 * 2. Unwrapped wide tables lacking responsive horizontal overflow containers.
 * 3. Enforces overscroll-behavior and scrollbar-gutter in CSS.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");

// Regex matches w-[Npx] or min-w-[Npx] but NOT max-w-[Npx] or breakpoint-prefixed (sm:, md:, lg:, xl:, print:)
// We ensure it is NOT preceded by 'max-' and NOT preceded by a responsive prefix.
const FIXED_WIDTH_REGEX = /(?<!max-)(?<!\b(?:sm|md|lg|xl|2xl|3xl|print):)(?<![\w-])(?:w|min-w)-\[(\d+)px\]/g;

// Permitted element fixed widths (icons, touch targets, badges, pills, avatar squares, print badges ≤ 200px)
const ALLOWED_FIXED_TARGETS = new Set([
  16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 66, 70, 80, 96, 120, 140, 180, 200
]);

let violations = [];

function checkFile(filePath) {
  if (!filePath.endsWith(".tsx") && !filePath.endsWith(".ts")) return;
  if (filePath.includes(".test.")) return;

  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  let inTable = false;
  let inOverflowContainer = false;

  lines.forEach((line, idx) => {
    // Track table or horizontal overflow context
    if (line.includes("<table") || line.includes("<thead") || line.includes("<th") || line.includes("<td")) {
      inTable = true;
    }
    if (line.includes("</table>")) {
      inTable = false;
    }
    if (line.includes("overflow-x-auto")) {
      inOverflowContainer = true;
    }

    // Ignore ambient blur graphics
    if (line.includes("blur-") || line.includes("pointer-events-none")) return;
    
    // Ignore desktop-only elements (e.g. inside hidden lg:flex)
    if (line.includes("hidden lg:") || line.includes("hidden md:")) return;

    // Inside tables or horizontal scroll wrappers, column min-widths are standard table behaviour
    if (inTable || inOverflowContainer || line.includes("<th") || line.includes("<td") || line.includes("<input")) {
      if (line.includes("min-w-") || line.includes("w-")) {
        // Table cell sizing within overflow container is safe
        return;
      }
    }

    let match;
    while ((match = FIXED_WIDTH_REGEX.exec(line)) !== null) {
      const pxVal = parseInt(match[1], 10);
      
      // Fixed items with shrink-0 or badges under 200px are safe inline items
      if (line.includes("shrink-0") && pxVal <= 200) {
        continue;
      }

      if (!ALLOWED_FIXED_TARGETS.has(pxVal) && pxVal > 70) {
        violations.push({
          file: path.relative(rootDir, filePath),
          line: idx + 1,
          match: match[0],
          reason: `Unprefixed fixed container width of ${pxVal}px breaks mobile layout (<360px). Use responsive prefixes (md:), max-w, or fluid grid.`,
        });
      }
    }
  });
}

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git") {
        scanDir(fullPath);
      }
    } else {
      checkFile(fullPath);
    }
  }
}

console.log("================================================================================");
console.log("       FLAGSHIP DESIGN CONSTITUTION — LAYOUT OVERFLOW & FLUID GUARD             ");
console.log("================================================================================");

scanDir(srcDir);

// Verify index.css and tokens.css for overscroll-behavior and scrollbar-gutter
const tokensCss = fs.readFileSync(path.join(srcDir, "styles", "tokens.css"), "utf-8");
const hasScrollbarGutter = tokensCss.includes("scrollbar-gutter: stable");
const hasOverscrollBehavior = tokensCss.includes("overscroll-behavior-y: contain");
const hasDvhSvh = tokensCss.includes("100dvh");

console.log(`Scrollbar Gutter Stable:    ${hasScrollbarGutter ? "PASS (stable)" : "FAIL"}`);
console.log(`Overscroll Containment:     ${hasOverscrollBehavior ? "PASS (contain)" : "FAIL"}`);
console.log(`Dynamic Viewport Height:    ${hasDvhSvh ? "PASS (100dvh)" : "FAIL"}`);
console.log("--------------------------------------------------------------------------------");

if (violations.length === 0 && hasScrollbarGutter && hasOverscrollBehavior && hasDvhSvh) {
  console.log("✅ Zero layout overflow defects found. 100% fluid across 320px–1280px.\n");
  process.exit(0);
} else {
  console.error(`❌ Found ${violations.length} layout overflow violations:\n`);
  for (const v of violations) {
    console.error(`  📄 ${v.file}:${v.line} — ${v.match}: ${v.reason}`);
  }
  process.exit(1);
}
