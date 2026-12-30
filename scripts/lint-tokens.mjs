#!/usr/bin/env node
/**
 * lint-tokens.mjs — Flagship Token Enforcement Linter
 * Ensures zero hardcoded hex, unmapped arbitrary pixel values, or un-tokenized visual styling.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const scanDirs = [
  path.join(rootDir, "src", "components"),
  path.join(rootDir, "src", "pages"),
];

// No component files are exempt from token discipline.
const ALLOWED_FILES = new Set([]);

// Patterns that violate design tokens
const ARBITRARY_HEX_PATTERN =
  /(?:bg|text|border|fill|stroke)-\[#(?:[0-9a-fA-F]{3,8})\]/g;
const INLINE_HEX_PATTERN = /style=\{[^}]*['"]#(?:[0-9a-fA-F]{3,8})['"][^}]*\}/g;
const ATOM_MOLECULE_LITERAL_HEX = /['"]#(?:[0-9a-fA-F]{3,8})['"]/g;
const ARBITRARY_PX_TEXT_PATTERN = /text-\[\d+px\]/g;
const ARBITRARY_PX_ROUNDED_PATTERN = /rounded-\[\d+px\]/g;
const ARBITRARY_DURATION_PATTERN = /duration-\[\d+ms\]/g;

let totalViolations = 0;
const violationsByFile = {};

function scanFile(filePath) {
  const baseName = path.basename(filePath);
  if (
    baseName.endsWith(".test.tsx") ||
    baseName.endsWith(".test.ts") ||
    baseName.endsWith(".stories.tsx") ||
    baseName.endsWith(".stories.ts")
  ) {
    return;
  }
  if (ALLOWED_FILES.has(baseName)) return;

  const isAtomOrMolecule =
    filePath.includes(`${path.sep}atoms${path.sep}`) ||
    filePath.includes(`${path.sep}molecules${path.sep}`);

  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    const checks = [
      {
        pattern: ARBITRARY_HEX_PATTERN,
        message: "Hardcoded arbitrary hex color class found",
      },
      {
        pattern: INLINE_HEX_PATTERN,
        message: "Hardcoded hex color in inline style found",
      },
      ...(isAtomOrMolecule
        ? [
            {
              pattern: ATOM_MOLECULE_LITERAL_HEX,
              message:
                "Literal hex color found in atom/molecule; use CSS token variables",
            },
          ]
        : []),
      {
        pattern: ARBITRARY_PX_TEXT_PATTERN,
        message:
          "Arbitrary text-[...px] found; use fluid typography or scale tokens",
      },
      {
        pattern: ARBITRARY_PX_ROUNDED_PATTERN,
        message: "Arbitrary rounded-[...px] found; use radius tokens",
      },
      {
        pattern: ARBITRARY_DURATION_PATTERN,
        message: "Arbitrary duration-[...ms] found; use motion tokens",
      },
    ];

    for (const check of checks) {
      const matches = line.match(check.pattern);
      if (matches) {
        if (!violationsByFile[filePath]) violationsByFile[filePath] = [];
        violationsByFile[filePath].push({
          line: lineNum,
          match: matches[0],
          rule: check.message,
        });
        totalViolations++;
      }
    }
  });
}

function walkDir(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath);
    } else if (
      entry.isFile() &&
      (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts"))
    ) {
      scanFile(fullPath);
    }
  }
}

console.log(
  "================================================================================",
);
console.log(
  "       FLAGSHIP DESIGN CONSTITUTION — TOKEN LINT CHECK                          ",
);
console.log(
  "================================================================================",
);

for (const dir of scanDirs) {
  walkDir(dir);
}

if (totalViolations === 0) {
  console.log(
    "✅ Zero token violations found across all components and pages.\n",
  );
  process.exit(0);
} else {
  console.error(
    `❌ Found ${totalViolations} token violations in ${Object.keys(violationsByFile).length} files:\n`,
  );
  for (const [file, issues] of Object.entries(violationsByFile)) {
    const relPath = path.relative(rootDir, file);
    console.error(`  📄 ${relPath}`);
    for (const issue of issues) {
      console.error(`     L${issue.line}: ${issue.match} — ${issue.rule}`);
    }
  }
  console.error(
    "\nPlease replace hardcoded values with design tokens in src/styles/tokens.css\n",
  );
  process.exit(1);
}
