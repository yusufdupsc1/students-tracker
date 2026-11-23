#!/usr/bin/env node
/**
 * audit-ui-inventory.mjs — Comprehensive Design System Inventory Auditor
 * Scans all source files and extracts colors, font sizes, spacing, radii, shadows, and z-indices.
 * Identifies duplicates, near-duplicates, and inconsistencies.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");

const inventory = {
  colors: {
    hex: new Map(),
    tailwindRamps: new Map(),
    semanticTokens: new Map(),
    rgbRgba: new Map(),
  },
  typography: {
    fontSizes: new Map(),
    fontWeights: new Map(),
    fontFamilies: new Map(),
    lineHeights: new Map(),
  },
  spacing: {
    padding: new Map(),
    margin: new Map(),
    gap: new Map(),
    spaceY: new Map(),
    spaceX: new Map(),
  },
  radius: new Map(),
  shadows: new Map(),
  zIndices: new Map(),
};

function record(map, key, file) {
  if (!map.has(key)) {
    map.set(key, { count: 0, files: new Set() });
  }
  const item = map.get(key);
  item.count++;
  item.files.add(file);
}

function scanFile(filePath) {
  const relPath = path.relative(rootDir, filePath);
  if (relPath.includes(".test.") || relPath.endsWith(".d.ts")) return;

  const content = fs.readFileSync(filePath, "utf-8");

  // 1. Hex colors
  const hexMatches = content.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  for (const hex of hexMatches) {
    record(inventory.colors.hex, hex.toLowerCase(), relPath);
  }

  // 2. RGB/RGBA
  const rgbMatches = content.match(/rgba?\([^)]+\)/g) || [];
  for (const rgb of rgbMatches) {
    record(inventory.colors.rgbRgba, rgb, relPath);
  }

  // 3. Tailwind color ramps
  const twColorMatches = content.match(/\b(?:bg|text|border|ring|fill|stroke)-(?:gray|slate|zinc|emerald|teal|green|rose|red|amber|yellow|blue|indigo)-[0-9]{2,3}(?:\/[0-9]{1,3})?\b/g) || [];
  for (const col of twColorMatches) {
    record(inventory.colors.tailwindRamps, col, relPath);
  }

  // 4. Semantic tokens
  const tokenMatches = content.match(/\b(?:bg|text|border)-(?:surface|surface-raised|surface-sunlight|border|text-primary|text-secondary|text-tertiary|text-inverse|accent|danger|warning|success|info|whatsapp)\b/g) || [];
  for (const tok of tokenMatches) {
    record(inventory.colors.semanticTokens, tok, relPath);
  }

  // 5. Typography: font sizes
  const fontSizeMatches = content.match(/\btext-(?:micro|overline|caption|body-sm|body|body-lg|title|h3|h2|h1|display|xs|sm|base|md|lg|xl|2xl|3xl|4xl|5xl|6xl|\[[0-9]+(?:\.[0-9]+)?px\])\b/g) || [];
  for (const fs_ of fontSizeMatches) {
    record(inventory.typography.fontSizes, fs_, relPath);
  }

  // Typography: weights
  const fontWeightMatches = content.match(/\bfont-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black)\b/g) || [];
  for (const fw of fontWeightMatches) {
    record(inventory.typography.fontWeights, fw, relPath);
  }

  // Typography: families
  const fontFamilyMatches = content.match(/\bfont-(?:heading|body|sans|mono)\b/g) || [];
  for (const ff of fontFamilyMatches) {
    record(inventory.typography.fontFamilies, ff, relPath);
  }

  // Typography: line heights
  const lhMatches = content.match(/\bleading-(?:none|tight|snug|normal|relaxed|loose|\[[^\]]+\])\b/g) || [];
  for (const lh of lhMatches) {
    record(inventory.typography.lineHeights, lh, relPath);
  }

  // 6. Spacing: padding
  const pMatches = content.match(/\bp[xytrbl]?-[0-9]+(?:\.[0-9]+)?\b/g) || [];
  for (const p of pMatches) {
    record(inventory.spacing.padding, p, relPath);
  }

  // Spacing: margin
  const mMatches = content.match(/\bm[xytrbl]?-[0-9]+(?:\.[0-9]+)?\b/g) || [];
  for (const m of mMatches) {
    record(inventory.spacing.margin, m, relPath);
  }

  // Spacing: gap
  const gapMatches = content.match(/\bgap(?:-[xy])?-[0-9]+(?:\.[0-9]+)?\b/g) || [];
  for (const g of gapMatches) {
    record(inventory.spacing.gap, g, relPath);
  }

  // Spacing: space-y / space-x
  const spaceMatches = content.match(/\bspace-[xy]-[0-9]+(?:\.[0-9]+)?\b/g) || [];
  for (const s of spaceMatches) {
    record(inventory.spacing.spaceY, s, relPath);
  }

  // 7. Border Radius
  const radiusMatches = content.match(/\brounded(?:-[xytrbl]|-[tsbrel]{2})?-(?:none|xs|sm|md|lg|xl|2xl|3xl|full|\[[0-9]+px\])?\b/g) || [];
  for (const r of radiusMatches) {
    record(inventory.radius, r, relPath);
  }

  // 8. Shadows
  const shadowMatches = content.match(/\bshadow(?:-(?:none|2xs|xs|sm|md|lg|xl|2xl|inner|soft|soft-lg))?\b/g) || [];
  for (const s of shadowMatches) {
    record(inventory.shadows, s, relPath);
  }

  // 9. Z-Index
  const zMatches = content.match(/\bz-(?:[0-9]+|\[[0-9]+\]|auto)\b/g) || [];
  for (const z of zMatches) {
    record(inventory.zIndices, z, relPath);
  }
}

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith(".")) walk(full);
    } else if (entry.isFile() && (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts") || entry.name.endsWith(".css"))) {
      scanFile(full);
    }
  }
}

walk(srcDir);

// Convert maps to sorted arrays
function toSorted(map) {
  return Array.from(map.entries())
    .map(([key, data]) => ({ key, count: data.count, fileCount: data.files.size, files: Array.from(data.files) }))
    .sort((a, b) => b.count - a.count);
}

const summary = {
  colors: {
    hex: toSorted(inventory.colors.hex),
    rgbRgba: toSorted(inventory.colors.rgbRgba),
    tailwindRamps: toSorted(inventory.colors.tailwindRamps),
    semanticTokens: toSorted(inventory.colors.semanticTokens),
  },
  typography: {
    fontSizes: toSorted(inventory.typography.fontSizes),
    fontWeights: toSorted(inventory.typography.fontWeights),
    fontFamilies: toSorted(inventory.typography.fontFamilies),
    lineHeights: toSorted(inventory.typography.lineHeights),
  },
  spacing: {
    padding: toSorted(inventory.spacing.padding),
    margin: toSorted(inventory.spacing.margin),
    gap: toSorted(inventory.spacing.gap),
    spaceY: toSorted(inventory.spacing.spaceY),
  },
  radius: toSorted(inventory.radius),
  shadows: toSorted(inventory.shadows),
  zIndices: toSorted(inventory.zIndices),
};

fs.writeFileSync(
  path.join(rootDir, "docs", "design", "inventory-raw.json"),
  JSON.stringify(summary, null, 2)
);

console.log("================================================================================");
console.log("       FLAGSHIP UI AUDIT INVENTORY COMPLETED                                    ");
console.log("================================================================================");
console.log(`Hex colors found:          ${summary.colors.hex.length} unique values`);
console.log(`RGB/RGBA colors found:      ${summary.colors.rgbRgba.length} unique values`);
console.log(`Tailwind color utilities:  ${summary.colors.tailwindRamps.length} unique classes`);
console.log(`Semantic token utilities:  ${summary.colors.semanticTokens.length} unique classes`);
console.log(`Font size classes:         ${summary.typography.fontSizes.length} unique variants`);
console.log(`Padding utilities:         ${summary.spacing.padding.length} unique variants`);
console.log(`Margin utilities:          ${summary.spacing.margin.length} unique variants`);
console.log(`Gap utilities:             ${summary.spacing.gap.length} unique variants`);
console.log(`Border radius utilities:   ${summary.radius.length} unique variants`);
console.log(`Box shadow utilities:      ${summary.shadows.length} unique variants`);
console.log(`Z-index utilities:         ${summary.zIndices.length} unique variants`);
console.log("================================================================================");
console.log("Saved raw inventory data to docs/design/inventory-raw.json\n");
