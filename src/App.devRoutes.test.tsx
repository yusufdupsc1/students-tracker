import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, it, expect } from "vitest";

describe("Production build excludes dev routes", () => {
  it("gates /tokens, /typography-lab, and /dev/* behind import.meta.env.DEV and eliminates them when DEV=false", () => {
    const appPath = path.resolve(process.cwd(), "src/App.tsx");
    const appSource = fs.readFileSync(appPath, "utf-8");

    expect(appSource).toContain("import.meta.env.DEV && TokenShowcase");
    expect(appSource).toContain("import.meta.env.DEV && TypographyLab");
    expect(appSource).toContain("import.meta.env.DEV && FontTest");

    // Run esbuild in a clean Node child process (with Vite's production define:
    // `import.meta.env.DEV = false` + syntax minification) to verify dead-code
    // elimination removes all dev routes and lazy component imports.
    const compiled = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        [
          "import fs from 'node:fs';",
          "import { transform } from 'esbuild';",
          "const src = fs.readFileSync(process.argv[1], 'utf8');",
          "const out = await transform(src, { loader: 'tsx', define: { 'import.meta.env.DEV': 'false' }, minifySyntax: true });",
          "process.stdout.write(out.code);",
        ].join(" "),
        appPath,
      ],
      { encoding: "utf-8" },
    );

    expect(compiled).not.toContain("/tokens");
    expect(compiled).not.toContain("/typography-lab");
    expect(compiled).not.toContain("/dev/font-test");
    expect(compiled).not.toContain("dev/font-test");
    expect(compiled).not.toContain("./pages/TokenShowcase");
    expect(compiled).not.toContain("./pages/TypographyLab");
    expect(compiled).not.toContain("./pages/FontTest");

    // When production `dist/assets` exists, verify compiled bundles contain zero dev routes
    const distAssetsDir = path.resolve(process.cwd(), "dist/assets");
    if (fs.existsSync(distAssetsDir)) {
      const jsFiles = fs
        .readdirSync(distAssetsDir)
        .filter((f) => f.endsWith(".js"));
      for (const file of jsFiles) {
        const chunk = fs.readFileSync(path.join(distAssetsDir, file), "utf-8");
        expect(chunk).not.toContain("TokenShowcase");
        expect(chunk).not.toContain("TypographyLab");
        expect(chunk).not.toContain("FontTest");
        expect(chunk).not.toContain("/typography-lab");
        expect(chunk).not.toContain("dev/font-test");
      }
    }
  });
});
