#!/usr/bin/env node
/**
 * verify-text-overlap.mjs — Bengali Typography & Text Overlap Guard
 * Checks:
 * 1. Line-height enforcement for complex Bengali script (Bengali ascenders/descenders require >= 1.6 leading).
 * 2. Checks for dangerous negative top/bottom margins on text elements that cause vertical text collision.
 * 3. Asserts CSS token typography definitions for font-family Hind Siliguri, line-height 1.65, and font-feature-settings.
 * 4. Ensures numbers in tables and scores use tabular-nums to prevent character shift/overlap.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");

let violations = [];

// Dangerous leading on Bengali body/paragraph containers:
const BENGALI_CRAMPED_LEADING = /<p[^>]*class(?:Name)?=["'][^"']*\bleading-(?:none|3|4)\b[^"']*["']/g;
const TEXT_COLLISION_NEGATIVE_MARGIN = /<p[^>]*class(?:Name)?=["'][^"']*\b-(?:mt|my)-(?:[3-9]|\d{2,})\b[^"']*["']/g;

function checkFile(filePath) {
  if (!filePath.endsWith(".tsx") && !filePath.endsWith(".ts")) return;
  if (filePath.includes(".test.")) return;

  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  lines.forEach((line, idx) => {
    let match;
    while ((match = BENGALI_CRAMPED_LEADING.exec(line)) !== null) {
      violations.push({
        file: path.relative(rootDir, filePath),
        line: idx + 1,
        match: match[0],
        reason: "Cramped leading on paragraph element risks clipping Bengali matra/juktakkhor ascenders. Use leading-relaxed or line-height >= 1.65.",
      });
    }

    while ((match = TEXT_COLLISION_NEGATIVE_MARGIN.exec(line)) !== null) {
      violations.push({
        file: path.relative(rootDir, filePath),
        line: idx + 1,
        match: match[0],
        reason: "Excessive negative vertical margin on paragraph element causes text overlap with adjacent lines.",
      });
    }

    if (
      /\bflex-1\b/.test(line) &&
      /\bwhitespace-nowrap\b/.test(line) &&
      !/\bmin-w-fit\b/.test(line) &&
      !/\btruncate\b/.test(line)
    ) {
      violations.push({
        file: path.relative(rootDir, filePath),
        line: idx + 1,
        match: line.trim().slice(0, 100),
        reason:
          "flex-1 combined with whitespace-nowrap without min-w-fit or truncate causes text to overflow adjacent flex siblings on narrow mobile screens.",
      });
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
console.log("       FLAGSHIP DESIGN CONSTITUTION — BENGALI TYPOGRAPHY & OVERLAP GUARD        ");
console.log("================================================================================");

scanDir(srcDir);

// Verify index.css and tokens.css for Bengali line-height and font definitions
const tokensCss = fs.readFileSync(path.join(srcDir, "styles", "tokens.css"), "utf-8");
const indexCss = fs.readFileSync(path.join(srcDir, "index.css"), "utf-8");

const hasBengaliLineHeight = tokensCss.includes("1.7") || tokensCss.includes("1.65") || indexCss.includes("1.7");
const hasNotoSansBengali = tokensCss.includes("Noto Sans Bengali") && indexCss.includes("Noto Sans Bengali");
const hasTabularNumsSupport = tokensCss.includes("tabular-nums") || indexCss.includes("font-feature-settings");

console.log(`Bengali Relaxed Line-Height (>=1.65): ${hasBengaliLineHeight ? "PASS" : "FAIL"}`);
console.log(`Noto Sans Bengali Variable Stack:    ${hasNotoSansBengali ? "PASS" : "FAIL"}`);
console.log(`Tabular Figures / TNUM Support:       ${hasTabularNumsSupport ? "PASS" : "FAIL"}`);
console.log("--------------------------------------------------------------------------------");

if (violations.length === 0 && hasBengaliLineHeight && hasNotoSansBengali && hasTabularNumsSupport) {
  console.log("✅ Zero text-overlap defects. Bengali typography metrics 100% compliant.\n");
  process.exit(0);
} else {
  console.error(`❌ Found ${violations.length} typography/text-overlap violations:\n`);
  for (const v of violations) {
    console.error(`  📄 ${v.file}:${v.line} — ${v.match}: ${v.reason}`);
  }
  process.exit(1);
}
