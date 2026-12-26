// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx") &&
      !entry.name.endsWith(".stories.ts") &&
      !entry.name.endsWith(".stories.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("Atomic architecture boundary & size invariants", () => {
  it("enforces <= 200 lines on atoms, molecules, templates, and refactored pages, and <= 650 lines on composite organisms", () => {
    const strictFiles = [
      ...collectTsFiles(path.join(ROOT, "src/components/atoms")),
      ...collectTsFiles(path.join(ROOT, "src/components/molecules")),
      ...collectTsFiles(path.join(ROOT, "src/components/templates")),
      path.join(ROOT, "src/pages/FLNCommandCenter.tsx"),
      path.join(ROOT, "src/pages/ReportCard.tsx"),
    ];
    const organismFiles = collectTsFiles(
      path.join(ROOT, "src/components/organisms"),
    );
    expect(strictFiles.length + organismFiles.length).toBeGreaterThan(20);

    const oversized: string[] = [];
    for (const filePath of strictFiles) {
      const lines = fs.readFileSync(filePath, "utf8").split("\n").length;
      if (lines > 200) {
        oversized.push(
          `${path.relative(ROOT, filePath)} (${lines} > 200 lines)`,
        );
      }
    }
    for (const filePath of organismFiles) {
      const lines = fs.readFileSync(filePath, "utf8").split("\n").length;
      if (lines > 650) {
        oversized.push(
          `${path.relative(ROOT, filePath)} (${lines} > 650 lines)`,
        );
      }
    }
    expect(oversized).toEqual([]);
  });

  it("rejects deliberate architectural boundary violations via ESLint", async () => {
    const eslint = new ESLint({
      cwd: ROOT,
      overrideConfigFile: path.join(ROOT, "eslint.config.js"),
    });

    const cases: Array<{
      name: string;
      filePath: string;
      code: string;
    }> = [
      {
        name: "atom importing molecule",
        filePath: path.join(ROOT, "src/components/atoms/Button.tsx"),
        code: `import { EmptyState } from "../molecules/EmptyState";\nexport function BadAtom() { return <EmptyState title="x" />; }\n`,
      },
      {
        name: "atom importing organism",
        filePath: path.join(ROOT, "src/components/atoms/Button.tsx"),
        code: `import { CommandPalette } from "../organisms/CommandPalette";\nexport function BadAtom() { return <CommandPalette />; }\n`,
      },
      {
        name: "molecule importing organism",
        filePath: path.join(ROOT, "src/components/molecules/EmptyState.tsx"),
        code: `import { AttendanceWidget } from "../organisms/AttendanceWidget";\nexport { AttendanceWidget };\n`,
      },
      {
        name: "molecule importing context value hook",
        filePath: path.join(ROOT, "src/components/molecules/EmptyState.tsx"),
        code: `import { useToast } from "../../contexts/ToastContext";\nexport function BadMol() { return String(typeof useToast); }\n`,
      },
      {
        name: "organism importing db/ directly",
        filePath: path.join(
          ROOT,
          "src/components/organisms/FlnSummaryStrip.tsx",
        ),
        code: `import { db } from "../../db/schema";\nexport const leak = db;\n`,
      },
      {
        name: "organism importing services/ directly",
        filePath: path.join(
          ROOT,
          "src/components/organisms/FlnSummaryStrip.tsx",
        ),
        code: `import { saveMarks } from "../../services";\nexport const leak = saveMarks;\n`,
      },
      {
        name: "template importing a page",
        filePath: path.join(
          ROOT,
          "src/components/templates/AppShellTemplate.tsx",
        ),
        code: `import ReportCard from "../../pages/ReportCard";\nexport { ReportCard };\n`,
      },
      {
        name: "refactored page importing db directly",
        filePath: path.join(ROOT, "src/pages/ReportCard.tsx"),
        code: `import { db } from "../db/schema";\nexport const leak = db;\n`,
      },
    ];

    for (const c of cases) {
      const results = await eslint.lintText(c.code, { filePath: c.filePath });
      const errors = results
        .flatMap((r) => r.messages)
        .filter((m) => m.severity === 2);
      expect(
        errors.length,
        `Expected ESLint error for deliberate violation "${c.name}"`,
      ).toBeGreaterThan(0);
    }

    // Valid import direction must pass cleanly
    const valid = await eslint.lintText(
      `import { Button } from "../atoms/Button";\nexport function GoodMolecule() { return <Button>সংরক্ষণ</Button>; }\n`,
      { filePath: path.join(ROOT, "src/components/molecules/EmptyState.tsx") },
    );
    const validErrors = valid
      .flatMap((r) => r.messages)
      .filter((m) => m.severity === 2);
    expect(validErrors).toEqual([]);
  }, 30000);
});
