import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(__dirname, "..");
const printCss = fs.readFileSync(path.join(rootDir, "src/print.css"), "utf8");

function collectComponentSources(dir: string): string {
  const parts: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      parts.push(collectComponentSources(full));
    } else if (
      entry.isFile() &&
      full.endsWith(".tsx") &&
      !full.endsWith(".test.tsx") &&
      !full.endsWith(".stories.tsx")
    ) {
      parts.push(fs.readFileSync(full, "utf8"));
    }
  }
  return parts.join("\n");
}

describe("print.css semantic-class contract", () => {
  it("contains no Tailwind utility-class-coupled selectors", () => {
    const withoutComments = printCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const utilitySelector =
      /\.(text|font|bg|border|mt|mb|ml|mr|w|h|gap|rounded|inline|space|px|py|pt|pb|p|m)-[a-zA-Z0-9[\]\\]/;
    const offenders = withoutComments
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) =>
          line.endsWith("{") && utilitySelector.test(line.replace(/^rc-/, "")),
      );
    expect(offenders).toEqual([]);
  });

  it("defines styles only for rc-* classes that exist in component or page markup", () => {
    const uiSources = [
      collectComponentSources(path.join(rootDir, "src/components")),
      collectComponentSources(path.join(rootDir, "src/pages")),
    ].join("\n");
    const rcClasses = new Set(
      [...printCss.matchAll(/\.(rc-[a-z-]+)/g)].flatMap((m) =>
        m[1] ? [m[1]] : [],
      ),
    );
    expect(rcClasses.size).toBeGreaterThan(15);
    for (const cls of rcClasses) {
      expect(
        uiSources.includes(cls),
        `print.css uses .${cls} but no component or page renders it`,
      ).toBe(true);
    }
  });

  it("keeps the exactly-2-pages geometry guardrails", () => {
    expect(printCss).toContain(".report-page {");
    expect(printCss).toContain("height: 282mm");
    expect(printCss).toContain(".page-front");
    expect(printCss).toContain("break-after: page");
    expect(printCss).toContain(".page-back");
  });
});
