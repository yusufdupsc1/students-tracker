import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeEach } from "vitest";
import { db } from "./schema";
import { freshTestDb, makeStudent } from "../test/dbHelper";
import { getFLSkills, type FLNSubject } from "../lib/flnSkills";
import seedJson from "../data/seed.json";

interface SeedFileShape {
  school: {
    id: string;
    name: string;
    village: string;
    postOffice: string;
    upazila: string;
    district: string;
  };
  gradingScale: Array<{
    minPercent: number;
    gpa: number;
    grade: string;
    remark: string;
  }>;
  classes: Array<{
    id: number;
    name: string;
    subjects: Array<{ id: string; name: string; fullMarks: number }>;
  }>;
  students: Array<{
    id: string;
    classId: number;
    roll: number;
    name: string;
    guardian?: string;
    village?: string;
    marks: Record<string, number | null>;
  }>;
  flnPhases?: Array<{
    id: string;
    studentId: string;
    classId: number;
    roll: number;
    phase: "baseline" | "midline" | "endline";
    subject: FLNSubject;
    scores: Record<string, number | null>;
  }>;
}

const seed = seedJson as unknown as SeedFileShape;

describe("Finding 2.1: synthetic demo seed & pre-auth isolation", () => {
  beforeEach(async () => {
    await freshTestDb();
  });

  it("demo seed.json validates against current school/class/student and 10-skill FLN schema", () => {
    expect(seed.school.id).toBe("school");
    expect(seed.school.name).not.toContain("বেজখন্ড");
    expect(seed.school.name).not.toContain("বেজখণ্ড");
    expect(seed.school.district).not.toContain("জয়পুরহাট");

    expect(seed.classes).toHaveLength(5);
    expect(seed.gradingScale).toHaveLength(7);

    expect(seed.students.length).toBeGreaterThan(0);
    expect(seed.students.length).toBeLessThanOrEqual(30);

    const seenIds = new Set<string>();
    for (const s of seed.students) {
      expect(s.id).toBe(`${s.classId}_${s.roll}`);
      expect(seenIds.has(s.id)).toBe(false);
      seenIds.add(s.id);
      expect(s.classId).toBeGreaterThanOrEqual(1);
      expect(s.classId).toBeLessThanOrEqual(5);
      expect(s.roll).toBeGreaterThan(0);
      expect(s.name.trim().length).toBeGreaterThan(0);
    }

    const phases = seed.flnPhases ?? [];
    expect(phases.length).toBeGreaterThan(0);
    expect(phases.length).toBeLessThan(100);

    for (const rec of phases) {
      const validDefs = getFLSkills(rec.subject);
      const validKeys = new Set(validDefs.map((d) => d.key));
      const maxMap = new Map(validDefs.map((d) => [d.key, d.maxScore]));
      expect(rec.id).toBe(
        `${rec.classId}_${rec.roll}_${rec.phase}_${rec.subject}`,
      );
      expect(rec.studentId).toBe(`${rec.classId}_${rec.roll}`);

      const scoreEntries = Object.entries(rec.scores);
      expect(scoreEntries.length).toBe(10);
      for (const [k, v] of scoreEntries) {
        expect(validKeys.has(k)).toBe(true);
        if (v !== null) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(maxMap.get(k)!);
        }
      }
    }
  });

  it("seedDemoData loads synthetic demo records into empty DB and refuses to overwrite existing students", async () => {
    const mod = await import("./seedReal");
    expect(typeof mod.seedDemoData).toBe("function");

    const loaded = await mod.seedDemoData();
    expect(loaded).toBe(true);
    expect(await db.students.count()).toBe(seed.students.length);
    expect(await db.flnPhases.count()).toBe((seed.flnPhases ?? []).length);

    // Must not overwrite existing teacher/user student data
    await freshTestDb();
    await db.students.put(
      makeStudent({ classId: 1, roll: 99, name: "শিক্ষক এন্ট্রি" }),
    );
    const skipped = await mod.seedDemoData();
    expect(skipped).toBe(false);
    expect(await db.students.count()).toBe(1);
    expect((await db.students.get("1_99"))?.name).toBe("শিক্ষক এন্ট্রি");
  });

  it("main.tsx pre-auth boot path does not import or run seedReal/seed.json", () => {
    const mainSource = fs.readFileSync(
      path.resolve(__dirname, "../main.tsx"),
      "utf-8",
    );
    expect(mainSource).not.toMatch(/seedReal/);
    expect(mainSource).not.toMatch(/seed\.json/);
  });

  it("verify-no-pii script detects denylist tokens and passes when clean", async () => {
    const { execFileSync } = await import("node:child_process");
    const os = await import("node:os");
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pii-scan-test-"));
    const distDir = path.join(tmpRoot, "dist");
    const denylistFile = path.join(os.tmpdir(), `denylist-${Date.now()}.txt`);

    try {
      fs.mkdirSync(path.join(distDir, "assets"), { recursive: true });
      fs.writeFileSync(path.join(distDir, "sw.js"), "// clean workbox sw\n");
      fs.writeFileSync(
        path.join(distDir, "assets", "seed-demo.js"),
        JSON.stringify(seed),
      );
      fs.writeFileSync(denylistFile, "SECRET_REAL_STUDENT_NAME\n");

      const scriptPath = path.resolve(
        __dirname,
        "../../scripts/verify-no-pii.mjs",
      );

      // Copy script into tmpRoot/scripts so it scans tmpRoot/dist
      fs.mkdirSync(path.join(tmpRoot, "scripts"), { recursive: true });
      fs.copyFileSync(
        scriptPath,
        path.join(tmpRoot, "scripts", "verify-no-pii.mjs"),
      );

      // Clean build passes
      execFileSync(
        process.execPath,
        [path.join(tmpRoot, "scripts", "verify-no-pii.mjs")],
        {
          env: {
            ...process.env,
            PII_DENYLIST_FILE: denylistFile,
            REQUIRE_PII_DENYLIST: "1",
          },
        },
      );

      // Polluting sw.js triggers non-zero failure
      fs.writeFileSync(
        path.join(distDir, "sw.js"),
        "// leaked SECRET_REAL_STUDENT_NAME\n",
      );
      expect(() =>
        execFileSync(
          process.execPath,
          [path.join(tmpRoot, "scripts", "verify-no-pii.mjs")],
          {
            env: {
              ...process.env,
              PII_DENYLIST_FILE: denylistFile,
              REQUIRE_PII_DENYLIST: "1",
            },
            stdio: "pipe",
          },
        ),
      ).toThrow();
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
      fs.rmSync(denylistFile, { force: true });
    }
  });
});
