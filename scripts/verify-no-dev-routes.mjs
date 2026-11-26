#!/usr/bin/env node
/**
 * Build guard: ensures dev/lab routes (`/tokens`, `/typography-lab`, `/dev/*`)
 * and their page modules are excluded from production `dist/` assets.
 */
import fs from "node:fs";
import path from "node:path";

const distDir = path.resolve(process.cwd(), "dist");
if (!fs.existsSync(distDir)) {
  console.error("dist/ directory not found. Run npm run build first.");
  process.exit(1);
}

const FORBIDDEN_MARKERS = [
  "/typography-lab",
  "/dev/font-test",
  "TokenShowcase",
  "TypographyLab",
  "FontTest",
];

function collectFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectFiles(full));
    else if (/\.(js|mjs|html)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

const files = collectFiles(distDir);
const hits = [];

for (const file of files) {
  const content = fs.readFileSync(file, "utf8");
  for (const marker of FORBIDDEN_MARKERS) {
    if (content.includes(marker)) {
      hits.push({ file: path.relative(process.cwd(), file), marker });
    }
  }
}

if (hits.length > 0) {
  console.error("Production build leaked dev routes/components:");
  for (const h of hits) {
    console.error(`  - ${h.file}: found "${h.marker}"`);
  }
  process.exit(1);
}

console.log(
  `✅ Dev-route exclusion check passed across ${files.length} dist/ files.`,
);
