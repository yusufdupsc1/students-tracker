#!/usr/bin/env node
/**
 * Lightweight staged-file runner (lint-staged equivalent) for ESLint & Prettier.
 * Runs only on git staged files under src/ / tests/ / root config & docs.
 */
import { execFileSync } from "node:child_process";

function getStagedFiles() {
  const out = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
    { encoding: "utf8" },
  );
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const files = getStagedFiles();
if (files.length === 0) {
  process.exit(0);
}

const eslintTargets = files.filter(
  (f) => f.startsWith("src/") && /\.(ts|tsx)$/.test(f),
);
const prettierTargets = files.filter((f) =>
  /^(src\/|tests\/).*\.(ts|tsx|js|jsx|json|md|css)$/.test(f),
);

if (eslintTargets.length > 0) {
  console.log(`[pre-commit] ESLint (${eslintTargets.length} file(s))...`);
  execFileSync("npx", ["eslint", "--max-warnings=0", ...eslintTargets], {
    stdio: "inherit",
  });
}

if (prettierTargets.length > 0) {
  console.log(`[pre-commit] Prettier (${prettierTargets.length} file(s))...`);
  execFileSync("npx", ["prettier", "--check", ...prettierTargets], {
    stdio: "inherit",
  });
}

console.log("[pre-commit] All staged checks passed.");
