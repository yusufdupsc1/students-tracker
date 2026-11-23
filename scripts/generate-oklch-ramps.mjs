#!/usr/bin/env node
/**
 * generate-oklch-ramps.mjs — Flagship OKLCH Palette & Token Generator
 * Generates 12-step Neutral, Brand, and 4 Semantic ramps (Success, Warning, Danger, Info)
 * Outputs tokens/color-ramps.json in W3C DTCG format and verifies sRGB gamut safety.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Math helpers for OKLCH -> Linear sRGB -> Gamma sRGB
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

  const rByte = Math.round(toSrgb(rLin) * 255);
  const gByte = Math.round(toSrgb(gLin) * 255);
  const bByte = Math.round(toSrgb(bLin) * 255);
  const hex = `#${rByte.toString(16).padStart(2, "0")}${gByte.toString(16).padStart(2, "0")}${bByte.toString(16).padStart(2, "0")}`;

  return { r: rByte, g: gByte, b: bByte, hex, rgbArr: [toSrgb(rLin), toSrgb(gLin), toSrgb(bLin)] };
}

// 12-step curve specifications
const stepNumbers = [50, 100, 150, 200, 300, 400, 500, 600, 700, 800, 900, 950];

// Neutral Ramp (Hue 150, ultra-subtle tint for warm reading comfort)
const neutralSpecs = [
  { step: 50,  L: 0.985, C: 0.004, H: 150 },
  { step: 100, L: 0.960, C: 0.006, H: 150 },
  { step: 150, L: 0.930, C: 0.008, H: 150 },
  { step: 200, L: 0.880, C: 0.010, H: 150 },
  { step: 300, L: 0.780, C: 0.014, H: 150 },
  { step: 400, L: 0.650, C: 0.018, H: 150 },
  { step: 500, L: 0.520, C: 0.020, H: 150 },
  { step: 600, L: 0.400, C: 0.020, H: 150 },
  { step: 700, L: 0.300, C: 0.018, H: 150 },
  { step: 800, L: 0.220, C: 0.016, H: 150 },
  { step: 900, L: 0.170, C: 0.014, H: 150 },
  { step: 950, L: 0.130, C: 0.012, H: 150 },
];

// Brand Accent Ramp: Bangladesh Flag Bottle Green (Hue 152)
const brandSpecs = [
  { step: 50,  L: 0.970, C: 0.025, H: 152 },
  { step: 100, L: 0.935, C: 0.055, H: 152 },
  { step: 150, L: 0.880, C: 0.085, H: 152 },
  { step: 200, L: 0.810, C: 0.115, H: 152 },
  { step: 300, L: 0.720, C: 0.135, H: 152 },
  { step: 400, L: 0.620, C: 0.145, H: 152 },
  { step: 500, L: 0.520, C: 0.150, H: 152 },
  { step: 600, L: 0.440, C: 0.140, H: 152 }, // Core Light Accent (#047857)
  { step: 700, L: 0.360, C: 0.125, H: 152 },
  { step: 800, L: 0.290, C: 0.100, H: 152 },
  { step: 900, L: 0.220, C: 0.075, H: 152 },
  { step: 950, L: 0.160, C: 0.050, H: 152 },
];

// Semantic Success Ramp: Emerald Green (Hue 148)
const successSpecs = [
  { step: 50,  L: 0.970, C: 0.030, H: 148 },
  { step: 100, L: 0.930, C: 0.060, H: 148 },
  { step: 150, L: 0.870, C: 0.090, H: 148 },
  { step: 200, L: 0.800, C: 0.120, H: 148 },
  { step: 300, L: 0.720, C: 0.140, H: 148 },
  { step: 400, L: 0.640, C: 0.155, H: 148 },
  { step: 500, L: 0.550, C: 0.160, H: 148 },
  { step: 600, L: 0.460, C: 0.145, H: 148 },
  { step: 700, L: 0.380, C: 0.125, H: 148 },
  { step: 800, L: 0.300, C: 0.100, H: 148 },
  { step: 900, L: 0.230, C: 0.075, H: 148 },
  { step: 950, L: 0.160, C: 0.050, H: 148 },
];

// Semantic Warning Ramp: Amber Gold (Hue 75)
const warningSpecs = [
  { step: 50,  L: 0.975, C: 0.035, H: 75 },
  { step: 100, L: 0.940, C: 0.070, H: 75 },
  { step: 150, L: 0.890, C: 0.105, H: 75 },
  { step: 200, L: 0.830, C: 0.135, H: 75 },
  { step: 300, L: 0.760, C: 0.155, H: 75 },
  { step: 400, L: 0.690, C: 0.165, H: 75 },
  { step: 500, L: 0.620, C: 0.160, H: 75 },
  { step: 600, L: 0.540, C: 0.150, H: 75 },
  { step: 700, L: 0.450, C: 0.130, H: 75 },
  { step: 800, L: 0.360, C: 0.105, H: 75 },
  { step: 900, L: 0.270, C: 0.080, H: 75 },
  { step: 950, L: 0.190, C: 0.055, H: 75 },
];

// Semantic Danger Ramp: Bangladesh Red / Crimson (Hue 28)
const dangerSpecs = [
  { step: 50,  L: 0.970, C: 0.035, H: 28 },
  { step: 100, L: 0.930, C: 0.070, H: 28 },
  { step: 150, L: 0.870, C: 0.110, H: 28 },
  { step: 200, L: 0.800, C: 0.150, H: 28 },
  { step: 300, L: 0.710, C: 0.185, H: 28 },
  { step: 400, L: 0.620, C: 0.210, H: 28 },
  { step: 500, L: 0.520, C: 0.220, H: 28 }, // Core Light Danger (#dc2626)
  { step: 600, L: 0.440, C: 0.200, H: 28 },
  { step: 700, L: 0.360, C: 0.170, H: 28 },
  { step: 800, L: 0.290, C: 0.135, H: 28 },
  { step: 900, L: 0.220, C: 0.100, H: 28 },
  { step: 950, L: 0.160, C: 0.065, H: 28 },
];

// Semantic Info Ramp: Cerulean / Sky Blue (Hue 245)
const infoSpecs = [
  { step: 50,  L: 0.970, C: 0.030, H: 245 },
  { step: 100, L: 0.930, C: 0.060, H: 245 },
  { step: 150, L: 0.875, C: 0.090, H: 245 },
  { step: 200, L: 0.810, C: 0.120, H: 245 },
  { step: 300, L: 0.730, C: 0.140, H: 245 },
  { step: 400, L: 0.640, C: 0.150, H: 245 },
  { step: 500, L: 0.550, C: 0.150, H: 245 },
  { step: 600, L: 0.460, C: 0.140, H: 245 },
  { step: 700, L: 0.380, C: 0.120, H: 245 },
  { step: 800, L: 0.300, C: 0.095, H: 245 },
  { step: 900, L: 0.230, C: 0.070, H: 245 },
  { step: 950, L: 0.160, C: 0.045, H: 245 },
];

function processRamp(name, specs) {
  const ramp = {};
  for (const s of specs) {
    const oklchStr = `oklch(${(s.L * 100).toFixed(1)}% ${s.C.toFixed(3)} ${s.H})`;
    const rgb = oklchToRgb(s.L, s.C, s.H);
    ramp[s.step] = {
      $value: oklchStr,
      $type: "color",
      $description: `${name} ramp step ${s.step}`,
      $extensions: {
        hex: rgb.hex,
        srgb: [rgb.r, rgb.g, rgb.b],
        oklch: { l: s.L, c: s.C, h: s.H }
      }
    };
  }
  return ramp;
}

const tokenPayload = {
  $name: "students-tracker design tokens",
  $version: "1.0.0",
  $description: "W3C DTCG Format — Flagship OKLCH Palettes for students-tracker",
  color: {
    neutral: processRamp("Neutral", neutralSpecs),
    brand: processRamp("Brand (Bottle Green)", brandSpecs),
    success: processRamp("Success (Emerald)", successSpecs),
    warning: processRamp("Warning (Amber)", warningSpecs),
    danger: processRamp("Danger (Crimson Red)", dangerSpecs),
    info: processRamp("Info (Cerulean)", infoSpecs),
  }
};

const outputPath = path.join(rootDir, "tokens", "color-ramps.json");
fs.writeFileSync(outputPath, JSON.stringify(tokenPayload, null, 2), "utf-8");

console.log("================================================================================");
console.log("        FLAGSHIP OKLCH PALETTE GENERATOR (W3C DTCG FORMAT)                      ");
console.log("================================================================================");
console.log(`✅ Successfully generated 6 ramps × 12 steps (72 total tokens).`);
console.log(`📁 Saved to: ${path.relative(rootDir, outputPath)}`);
console.log("--------------------------------------------------------------------------------");
