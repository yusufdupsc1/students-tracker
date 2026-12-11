import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("Typography & Professional Variable Font Stack Integrity", () => {
  const rootDir = path.resolve(__dirname, "../..");
  const indexCss = fs.readFileSync(
    path.join(rootDir, "src/index.css"),
    "utf-8",
  );
  const tokensCss = fs.readFileSync(
    path.join(rootDir, "src/styles/tokens.css"),
    "utf-8",
  );
  const printCss = fs.readFileSync(
    path.join(rootDir, "src/print.css"),
    "utf-8",
  );
  const indexHtml = fs.readFileSync(path.join(rootDir, "index.html"), "utf-8");
  const tailwindConfig = fs.readFileSync(
    path.join(rootDir, "tailwind.config.js"),
    "utf-8",
  );

  describe("1. Complete Variable Font Declarations (Noto Sans Bengali & Inter)", () => {
    it("declares native variable @font-face for Noto Sans Bengali (100-900) and Inter (100-900)", () => {
      expect(indexCss).toContain('font-family: "Noto Sans Bengali"');
      expect(indexCss).toContain('font-family: "Inter"');
      expect(indexCss).toContain("font-weight: 100 900;");
      expect(indexCss).toContain('font-family: "JetBrains Mono"');
    });

    it("enforces font-display: swap on all @font-face declarations to prevent FOIT", () => {
      const fontFaces = indexCss.match(/@font-face\s*\{[^}]+\}/g) || [];
      expect(fontFaces.length).toBeGreaterThanOrEqual(3);
      for (const ff of fontFaces) {
        expect(ff).toContain("font-display: swap;");
      }
    });

    it("verifies all referenced font files exist on the filesystem", () => {
      expect(
        fs.existsSync(
          path.join(rootDir, "public/fonts/NotoSansBengali-Variable.woff2"),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(rootDir, "public/fonts/InterVariable.woff2")),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(rootDir, "public/fonts/JetBrainsMono-Variable.woff2"),
        ),
      ).toBe(true);
    });

    it("verifies Hind Siliguri has been completely removed from active font definitions", () => {
      expect(indexCss).not.toContain("Hind Siliguri");
      expect(tailwindConfig).not.toContain("Hind Siliguri");
      expect(tokensCss).not.toContain("Hind Siliguri");
      expect(printCss).not.toContain("Hind Siliguri");
      expect(indexHtml).not.toContain("HindSiliguri");
    });
  });

  describe("2. CSS Variables & Latin-First Global Font Stack", () => {
    it("exposes --font-latin, --font-bangla, and --font-mono in tokens.css", () => {
      expect(tokensCss).toContain("--font-latin:");
      expect(tokensCss).toContain("--font-bangla:");
      expect(tokensCss).toContain("--font-mono:");
    });

    it("pairs Latin first in the global font stack for clean glyph fall-through", () => {
      expect(indexCss).toContain(
        "var(--font-latin), var(--font-bangla), system-ui",
      );
      expect(tokensCss).toContain(
        "var(--font-latin), var(--font-bangla), system-ui",
      );
    });

    it("provides explicit font-bangla, font-english, and font-bilingual utility classes", () => {
      expect(indexCss).toContain(".font-bangla");
      expect(indexCss).toContain(".font-english");
      expect(indexCss).toContain(".font-bilingual");
    });

    it("binds tailwind.config.js fontFamily to CSS variables", () => {
      expect(tailwindConfig).toContain("var(--font-latin)");
      expect(tailwindConfig).toContain("var(--font-bangla)");
      expect(tailwindConfig).toContain("var(--font-mono)");
    });

    it("maintains print CSS parity with the CSS variable font stack", () => {
      expect(printCss).toContain("var(--font-latin), var(--font-bangla)");
    });
  });

  describe("3. 100% Offline & Zero External Cloud Dependency", () => {
    it("ensures index.html contains zero external font CDN calls", () => {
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

  describe("4. Bengali Conjunct Safety & Shading Rules", () => {
    it("enforces font-synthesis: none and ligature features", () => {
      expect(indexCss).toContain("font-synthesis: none;");
      expect(indexCss).toContain('"liga" 1');
      expect(indexCss).toContain('"calt" 1');
      expect(indexCss).toContain('"locl" 1');
    });

    it("enforces :lang(bn) line-height: 1.7 and zero letter-spacing", () => {
      expect(indexCss).toContain(":lang(bn)");
      expect(indexCss).toContain("line-height: 1.7;");
      expect(indexCss).toContain("letter-spacing: 0 !important;");
      expect(indexCss).toContain("text-transform: none !important;");
    });

    it("neutralizes tracking and uppercase on Bengali elements", () => {
      expect(indexCss).toContain(':lang(bn) [class*="tracking-"]');
      expect(indexCss).toContain(':lang(bn) [class*="uppercase"]');
    });

    it("enforces tabular numerals for academic numbers and scores", () => {
      expect(indexCss).toContain("font-variant-numeric: tabular-nums");
      expect(indexCss).toContain('"tnum" 1');
      expect(tokensCss).toContain("font-variant-numeric: tabular-nums");
    });
  });
});
