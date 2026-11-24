import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Typography & Professional Font Stack Integrity", () => {
  const rootDir = path.resolve(__dirname, "../..");
  const indexCss = fs.readFileSync(path.join(rootDir, "src/index.css"), "utf-8");
  const tokensCss = fs.readFileSync(path.join(rootDir, "src/styles/tokens.css"), "utf-8");
  const printCss = fs.readFileSync(path.join(rootDir, "src/print.css"), "utf-8");
  const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf-8");
  const tailwindConfig = fs.readFileSync(path.join(rootDir, "tailwind.config.js"), "utf-8");

  describe("1. Complete 5-weight Hind Siliguri Native Font Coverage", () => {
    it("declares native @font-face for all 5 weights: Light (300), Regular (400), Medium (500), SemiBold (600), and Bold (700)", () => {
      const weights = [300, 400, 500, 600, 700];
      for (const w of weights) {
        const regex = new RegExp(`font-family:\\s*"Hind Siliguri"[\\s\\S]*?font-weight:\\s*${w}`);
        expect(indexCss).toMatch(regex);
      }
    });

    it("enforces font-display: swap on all @font-face declarations to prevent Flash of Invisible Text (FOIT)", () => {
      const fontFaces = indexCss.match(/@font-face\s*\{[^}]+\}/g) || [];
      expect(fontFaces.length).toBeGreaterThanOrEqual(7); // 5 Hind Siliguri + 2 Noto Sans Bengali
      for (const ff of fontFaces) {
        expect(ff).toContain("font-display: swap;");
      }
    });

    it("verifies all referenced font files exist on the filesystem", () => {
      const fontUrlMatches = indexCss.match(/url\(["']\.\/assets\/fonts\/([^"']+)["']\)/g) || [];
      expect(fontUrlMatches.length).toBeGreaterThanOrEqual(5);

      for (const match of fontUrlMatches) {
        const fileName = match.replace(/url\(["']\.\/assets\/fonts\//, "").replace(/["']\)/, "");
        const filePath = path.join(rootDir, "src/assets/fonts", fileName);
        expect(fs.existsSync(filePath), `Font asset ${fileName} should exist`).toBe(true);
      }
    });
  });

  describe("2. Bilingual Font Stack & Professional Typography Pairing", () => {
    it("pairs Hind Siliguri with Inter and modern system UI fonts in root font stack", () => {
      expect(indexCss).toContain('"Hind Siliguri", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto');
    });

    it("provides explicit font-bangla and font-english utility classes", () => {
      expect(indexCss).toContain(".font-bangla");
      expect(indexCss).toContain(".font-english");
      expect(indexCss).toContain(".font-bilingual");
    });

    it("declares bilingual, english, and bangla font families in tailwind.config.js", () => {
      expect(tailwindConfig).toContain("english:");
      expect(tailwindConfig).toContain("bangla:");
      expect(tailwindConfig).toContain("Inter");
      expect(tailwindConfig).toContain("Hind Siliguri");
    });

    it("maintains print CSS parity with the professional bilingual font stack", () => {
      expect(printCss).toContain('"Hind Siliguri", "Inter", "Noto Sans Bengali"');
    });
  });

  describe("3. 100% Offline & Zero External Cloud Dependency", () => {
    it("ensures index.html contains zero external font CDN calls (no fonts.googleapis.com or cdn)", () => {
      expect(indexHtml).not.toContain("fonts.googleapis.com");
      expect(indexHtml).not.toContain("fonts.gstatic.com");
      expect(indexHtml).not.toContain("use.typekit.net");
    });

    it("ensures CSS contains zero external URLs in @font-face", () => {
      const fontFaces = indexCss.match(/@font-face\s*\{[^}]+\}/g) || [];
      for (const ff of fontFaces) {
        expect(ff).not.toMatch(/https?:\/\//);
      }
    });
  });

  describe("4. Bengali Conjunct Safety & CLS Elimination", () => {
    it("enforces --line-height-body-bangla: 1.65 to prevent matra and conjunct clipping", () => {
      expect(tokensCss).toContain("--line-height-body-bangla: 1.65");
      expect(indexCss).toContain("line-height: var(--line-height-body-bangla, 1.65)");
    });

    it("includes metric-matched fallback @font-face to prevent layout shift", () => {
      expect(tokensCss).toContain('font-family: "HindSiliguri-Fallback"');
      expect(tokensCss).toContain("ascent-override: 95%");
      expect(tokensCss).toContain("descent-override: 25%");
    });

    it("enforces tabular numerals for academic numbers and scores", () => {
      expect(indexCss).toContain("font-variant-numeric: tabular-nums");
      expect(indexCss).toContain('"tnum" 1');
      expect(tokensCss).toContain("font-variant-numeric: tabular-nums");
    });
  });
});
