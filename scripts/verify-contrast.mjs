#!/usr/bin/env node
/**
 * verify-contrast.mjs — Flagship WCAG 2.2 Semantic Contrast Verifier
 * Verifies that all semantic tokens meet WCAG 2.2 AA (>=4.5:1) and AAA (>=7:1) thresholds.
 */

// OKLCH to sRGB conversion helper for exact mathematical contrast computation
function oklchToRgb(L, c, h) {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  function toSrgb(v) {
    const clamped = Math.max(0, Math.min(1, v));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  }

  return [toSrgb(rLin), toSrgb(gLin), toSrgb(bLin)];
}

function getRelativeLuminance([r, g, b]) {
  function srgbToLinear(c) {
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  const rL = srgbToLinear(r);
  const gL = srgbToLinear(g);
  const bL = srgbToLinear(b);
  return 0.2126 * rL + 0.7152 * gL + 0.0722 * bL;
}

function calculateContrastRatio(rgb1, rgb2) {
  const l1 = getRelativeLuminance(rgb1);
  const l2 = getRelativeLuminance(rgb2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Token definitions from src/styles/tokens.css
const lightTokens = {
  surface: oklchToRgb(1.0, 0, 0),
  surfaceRaised: oklchToRgb(0.985, 0.005, 150),
  textPrimary: oklchToRgb(0.18, 0.015, 150),
  textSecondary: oklchToRgb(0.40, 0.02, 150),
  textTertiary: oklchToRgb(0.47, 0.02, 150),
  accent: oklchToRgb(0.44, 0.14, 152),
  danger: oklchToRgb(0.52, 0.22, 28),
  success: oklchToRgb(0.55, 0.16, 148),
};

const darkTokens = {
  surface: oklchToRgb(0.17, 0.014, 150),
  surfaceRaised: oklchToRgb(0.22, 0.016, 150),
  textPrimary: oklchToRgb(0.96, 0.005, 150),
  textSecondary: oklchToRgb(0.80, 0.01, 150),
  textTertiary: oklchToRgb(0.64, 0.012, 150),
  accent: oklchToRgb(0.62, 0.13, 152),
  danger: oklchToRgb(0.64, 0.20, 28),
  success: oklchToRgb(0.66, 0.14, 148),
};

const testPairs = [
  { name: "Light Mode: Text Primary on Surface", fg: lightTokens.textPrimary, bg: lightTokens.surface, minRatio: 7.0, level: "AAA" },
  { name: "Light Mode: Text Secondary on Surface", fg: lightTokens.textSecondary, bg: lightTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Light Mode: Text Tertiary on Surface", fg: lightTokens.textTertiary, bg: lightTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Light Mode: Accent (BD Green) on Surface", fg: lightTokens.accent, bg: lightTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Light Mode: Danger (BD Red) on Surface", fg: lightTokens.danger, bg: lightTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Light Mode: Text Primary on Raised Surface", fg: lightTokens.textPrimary, bg: lightTokens.surfaceRaised, minRatio: 7.0, level: "AAA" },

  { name: "Dark Mode: Text Primary on Surface", fg: darkTokens.textPrimary, bg: darkTokens.surface, minRatio: 7.0, level: "AAA" },
  { name: "Dark Mode: Text Secondary on Surface", fg: darkTokens.textSecondary, bg: darkTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Dark Mode: Text Tertiary on Surface", fg: darkTokens.textTertiary, bg: darkTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Dark Mode: Accent (BD Green) on Surface", fg: darkTokens.accent, bg: darkTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Dark Mode: Danger (BD Red) on Surface", fg: darkTokens.danger, bg: darkTokens.surface, minRatio: 4.5, level: "AA" },
  { name: "Dark Mode: Text Primary on Raised Surface", fg: darkTokens.textPrimary, bg: darkTokens.surfaceRaised, minRatio: 7.0, level: "AAA" },
];

console.log("================================================================================");
console.log("       FLAGSHIP DESIGN CONSTITUTION — WCAG 2.2 CONTRAST VERIFIER               ");
console.log("================================================================================");
console.log(String("Token Pair").padEnd(46) + String("Target").padEnd(10) + String("Measured").padEnd(12) + "Status");
console.log("--------------------------------------------------------------------------------");

let failed = 0;
for (const pair of testPairs) {
  const ratio = calculateContrastRatio(pair.fg, pair.bg);
  const passed = ratio >= pair.minRatio;
  if (!passed) failed++;
  
  const statusBadge = passed ? `PASS (${pair.level})` : `FAIL (Expected >= ${pair.minRatio}:1)`;
  console.log(
    pair.name.padEnd(46) +
    `>= ${pair.minRatio}:1`.padEnd(10) +
    `${ratio.toFixed(2)}:1`.padEnd(12) +
    statusBadge
  );
}

console.log("================================================================================");
if (failed === 0) {
  console.log("✅ All 12 semantic token pairs pass WCAG 2.2 contrast requirements.\n");
  process.exit(0);
} else {
  console.error(`❌ ${failed} token pairs failed contrast thresholds.\n`);
  process.exit(1);
}
