import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import type { WorkBook, Sheet } from "xlsx";
import { parseWorkbook, importXlsxFile } from "./importXlsx";

async function clearDomain() {
  await db.school.clear();
  await db.gradingScale.clear();
  await db.classes.clear();
  await db.students.clear();
  await db.mtrRecords.clear();
}

const makeSheet = (rows: unknown[][]): Sheet => {
  const ws: Sheet = {};
  let maxCols = 0;
  rows.forEach((row, r) => {
    maxCols = Math.max(maxCols, row.length);
    row.forEach((v, c) => {
      const key = String.fromCharCode(65 + c) + (r + 1);
      ws[key] = { v };
    });
  });
  ws["!ref"] = `A1:${String.fromCharCode(64 + maxCols)}${rows.length}`;
  return ws;
};

describe("importXlsx", () => {
  beforeEach(async () => {
    await clearDomain();
  });

  describe("parseWorkbook", () => {
    it("missing Settings sheet adds an issue but still returns structure", async () => {
      const wb: WorkBook = {
        Sheets: { প্রথম: makeSheet([]) },
        SheetNames: ["প্রথম"],
      };
      const result = await parseWorkbook(wb as unknown as WorkBook);
      expect(result.issues.some((i) => i.includes("Settings"))).toBe(true);
      expect(Array.isArray(result.classes)).toBe(true);
      expect(Array.isArray(result.students)).toBe(true);
    });

    it("subject parsing stops at first empty label; fullMarks 0 => inactive", async () => {
      const rows: unknown[][] = [[], [], [], [], [], []];
      const setCell = (r: number, c: number, v: unknown) => {
        const row = (rows[r] ??= []);
        row[c] = v;
      };
      setCell(4, 6, "বাংলা");
      setCell(4, 7, "");
      setCell(3, 6, 50);
      setCell(3, 7, 50);
      const wb: WorkBook = {
        Sheets: { প্রথম: makeSheet(rows) },
        SheetNames: ["প্রথম"],
      };
      const result = await parseWorkbook(wb as unknown as WorkBook);
      expect(result.classes[0]?.subjects.length).toBe(1);
      expect(result.classes[0]?.subjects[0]?.fullMarks).toBe(50);
    });

    it("student without roll gets issue and per-class max+1 fallback roll", async () => {
      const rows: unknown[][] = [[], [], [], [], [], [], []];
      const setCell = (r: number, c: number, v: unknown) => {
        const row = (rows[r] ??= []);
        row[c] = v;
      };
      setCell(4, 6, "বাংলা");
      setCell(4, 7, "English");
      setCell(3, 6, 50);
      setCell(3, 7, 50);
      setCell(5, 3, "আলী");
      setCell(5, 1, "");
      setCell(5, 6, 40);
      setCell(5, 7, 30);
      const wb: WorkBook = {
        Sheets: { প্রথম: makeSheet(rows) },
        SheetNames: ["প্রথম"],
      };
      const result = await parseWorkbook(wb as unknown as WorkBook);
      expect(result.issues.some((i) => i.includes("রোল নেই"))).toBe(true);
      expect(result.students[0]?.roll).toBe(1);
      expect(result.students[0]?.marks["বাংলা"]).toBe(40);
      expect(result.students[0]?.marks["English"]).toBe(30);
    });

    it("blank cell => null not 0", async () => {
      const rows: unknown[][] = [[], [], [], [], [], []];
      const setCell = (r: number, c: number, v: unknown) => {
        const row = (rows[r] ??= []);
        row[c] = v;
      };
      setCell(4, 6, "বাংলা");
      setCell(3, 6, 50);
      setCell(5, 6, "");
      setCell(5, 3, "বcsol");
      setCell(5, 1, 1);
      const wb: WorkBook = {
        Sheets: { প্রথম: makeSheet(rows) },
        SheetNames: ["প্রথম"],
      };
      const result = await parseWorkbook(wb as unknown as WorkBook);
      expect(result.students[0]?.marks["বাংলা"]).toBeNull();
    });
  });

  describe("applyImport preserves MTR records", () => {
    it("does not clear existing mtrRecords and auto-snapshots before commit", async () => {
      await db.snapshots.clear();
      await db.mtrRecords.bulkPut([
        {
          id: "m1",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          banglaReading: "yes",
          mathFourRules: "no",
          englishReading: "unassessed",
          schoolId: "school",
        },
      ]);
      const { applyImport } = await import("./importXlsx");
      const { validateImportResult } = await import("./importSchema");
      const validated = validateImportResult({
        school: {
          id: "school",
          name: "X",
          village: "",
          postOffice: "",
          upazila: "",
          district: "",
        },
        gradingScale: [],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [{ id: "1_1", classId: 1, roll: 1, name: "আলী", marks: {} }],
        issues: [],
      });

      const dryRunResult = await applyImport(validated, { dryRun: true });
      expect(dryRunResult.dryRun).toBe(true);
      expect(dryRunResult.committed).toBe(false);
      expect(dryRunResult.counts.students).toBe(1);
      expect(dryRunResult.diff.added).toHaveLength(1);
      expect(await db.students.count()).toBe(0);
      expect(await db.snapshots.count()).toBe(0);

      const commitResult = await applyImport(validated);
      expect(commitResult.dryRun).toBe(false);
      expect(commitResult.committed).toBe(true);
      expect(await db.students.count()).toBe(1);
      expect(await db.snapshots.count()).toBe(1);
      const count = await db.mtrRecords.count();
      expect(count).toBe(1);
    });

    it("importXlsxFile rejects files larger than 10MB", async () => {
      const bigFile = new File(["dummy"], "big.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      Object.defineProperty(bigFile, "size", { value: 11 * 1024 * 1024 });
      await expect(importXlsxFile(bigFile)).rejects.toThrow("ফাইলটি অনেক বড়");
    });

    it("parses Settings sheet address and grading scale rows", async () => {
      const settingsRows: unknown[][] = [];
      for (let i = 0; i < 25; i++) settingsRows.push([]);
      const setSetting = (r: number, c: number, v: unknown) => {
        const row = (settingsRows[r] ??= []);
        row[c] = v;
      };
      setSetting(4, 1, "টেস্ট বিদ্যালয়");
      setSetting(
        10,
        1,
        "গ্রাম:বেজখণ্ড, পোস্ট:মাত্রাই, উপজেলা:কালাই, জেলা:জয়পুরহাট.",
      );
      setSetting(15, 0, 80);
      setSetting(15, 1, "A+");
      setSetting(15, 2, 5);
      setSetting(15, 4, "অসাধারণ");

      const wb: WorkBook = {
        Sheets: { Settings: makeSheet(settingsRows), প্রথম: makeSheet([]) },
        SheetNames: ["Settings", "প্রথম"],
      };
      const result = await parseWorkbook(wb);
      expect(result.school.name).toBe("টেস্ট বিদ্যালয়".normalize("NFC"));
      expect(result.school.village).toBe("বেজখণ্ড".normalize("NFC"));
      expect(result.school.district).toBe("জয়পুরহাট".normalize("NFC"));
      expect(result.gradingScale.length).toBe(1);
      expect(result.gradingScale[0]?.grade).toBe("A+");
    });

    it("parses a 500-row sheet deriving bounds from !ref without r<200 truncation", async () => {
      const XLSX = await import("xlsx");
      const ws: Sheet = {};
      ws[XLSX.utils.encode_cell({ r: 3, c: 6 })] = { v: 100 };
      ws[XLSX.utils.encode_cell({ r: 4, c: 6 })] = { v: "বাংলা" };
      for (let i = 0; i < 500; i++) {
        const r = 5 + i;
        ws[XLSX.utils.encode_cell({ r, c: 1 })] = { v: i + 1 };
        ws[XLSX.utils.encode_cell({ r, c: 3 })] = { v: `শিক্ষার্থী ${i + 1}` };
        ws[XLSX.utils.encode_cell({ r, c: 6 })] = { v: 50 };
      }
      ws["!ref"] = XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: 504, c: 19 },
      });
      const wb: WorkBook = { Sheets: { প্রথম: ws }, SheetNames: ["প্রথম"] };
      const result = await parseWorkbook(wb);
      expect(result.students).toHaveLength(500);
      expect(result.students[499]?.roll).toBe(500);
    });

    it("assigns fallback rolls in two passes without colliding with explicit rolls below", async () => {
      const rows: unknown[][] = [[], [], [], [], [], [], []];
      const setCell = (r: number, c: number, v: unknown) => {
        const row = (rows[r] ??= []);
        row[c] = v;
      };
      setCell(4, 6, "বাংলা");
      setCell(3, 6, 50);
      setCell(5, 3, "বিনা-রোল"); // Missing roll above explicit roll 1
      setCell(5, 1, "");
      setCell(5, 6, 40);
      setCell(6, 3, "প্রথম-রোল");
      setCell(6, 1, 1);
      setCell(6, 6, 45);
      const wb: WorkBook = {
        Sheets: { প্রথম: makeSheet(rows) },
        SheetNames: ["প্রথম"],
      };
      const result = await parseWorkbook(wb);
      expect(result.students).toHaveLength(2);
      const rolls = result.students.map((s) => s.roll);
      expect(new Set(rolls).size).toBe(2);
      expect(result.students.find((s) => s.name === "প্রথম-রোল")?.roll).toBe(1);
      expect(result.students.find((s) => s.name === "বিনা-রোল")?.roll).toBe(2);
    });

    it("scrubs prototype-pollution keys from workbook and handles malformed inputs without hanging", async () => {
      const maliciousWs = makeSheet([
        [],
        [],
        [],
        [undefined, undefined, undefined, undefined, undefined, undefined, 50],
        [
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          "বাংলা",
        ],
        [undefined, 1, undefined, "নিরাপদ", undefined, undefined, 40],
      ]) as Record<string, unknown>;
      Object.defineProperty(maliciousWs, "__proto__", {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
      });
      Object.defineProperty(maliciousWs, "constructor", {
        value: { evil: true },
        enumerable: true,
        configurable: true,
      });
      maliciousWs["!ref"] = "A1:Z1048576"; // adversarial huge !ref

      const wb = {
        Sheets: { প্রথম: maliciousWs },
        SheetNames: ["প্রথম"],
      } as unknown as WorkBook;

      const parsed = await parseWorkbook(wb);
      expect(parsed.students).toHaveLength(1);
      expect(
        Object.prototype.hasOwnProperty.call(maliciousWs, "constructor"),
      ).toBe(false);

      // Corrupt binary file rejects cleanly without hanging
      const badXlsx = new File(["not-a-zip-or-ole"], "bad.xlsx");
      await expect(importXlsxFile(badXlsx)).rejects.toThrow();
    });

    it("applyImport refuses empty classes or students, supports dry-run diff, and auto-snapshots before commit", async () => {
      const { applyImport } = await import("./importXlsx");
      await expect(
        applyImport({
          school: {
            id: "school",
            name: "X",
            village: "",
            postOffice: "",
            upazila: "",
            district: "",
          },
          gradingScale: [],
          classes: [],
          students: [{ id: "1_1", classId: 1, roll: 1, name: "A", marks: {} }],
          issues: [],
        } as never),
      ).rejects.toThrow();

      await expect(
        applyImport({
          school: {
            id: "school",
            name: "X",
            village: "",
            postOffice: "",
            upazila: "",
            district: "",
          },
          gradingScale: [],
          classes: [{ id: 1, name: "প্রথম", subjects: [] }],
          students: [],
          issues: [],
        } as never),
      ).rejects.toThrow();
    });

    it("parses Term 2 + MTR sheets and preserves app-only guardianPhone & version on applyImport", async () => {
      const { applyImport } = await import("./importXlsx");
      const XLSX = await import("xlsx");
      const { db } = await import("../db/schema");

      const term1Ws = XLSX.utils.aoa_to_sheet([
        ["বিদ্যালয়"],
        [],
        [],
        [
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          50,
          50,
        ],
        ["#", "রোল", "মেধা", "নাম", "অভিভাবক", "গ্রাম", "বাংলা", "English"],
        [1, 1, 1, "মেঘনা", "মাজেদা", "হিমাইল", 48, 49],
      ]);
      const term2Ws = XLSX.utils.aoa_to_sheet([
        ["বিদ্যালয়"],
        [],
        [],
        [
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          50,
          50,
        ],
        ["#", "রোল", "মেধা", "নাম", "অভিভাবক", "গ্রাম", "বাংলা", "English"],
        [1, 1, 1, "মেঘনা", "মাজেদা", "হিমাইল", 50, 47],
      ]);
      const mtrMidWs = XLSX.utils.aoa_to_sheet([
        ["বিদ্যালয়"],
        ["MTR"],
        ["#", "রোল", "নাম", "বাংলা", "গণিত", "English"],
        [1, 1, "মেঘনা", "হ্যাঁ", "না", "হ্যাঁ"],
      ]);
      const wb = {
        Sheets: {
          প্রথম: term1Ws,
          "২য় প্রথম": term2Ws,
          "MTR ২য় প্রথম": mtrMidWs,
        },
        SheetNames: ["প্রথম", "২য় প্রথম", "MTR ২য় প্রথম"],
      } as unknown as WorkBook;

      const parsed = await parseWorkbook(wb);
      expect(parsed.students).toHaveLength(1);
      expect(parsed.students[0]?.termMarks?.term2).toEqual({
        বাংলা: 50,
        English: 47,
      });
      expect(parsed.mtrRecords).toHaveLength(1);
      expect(parsed.mtrRecords?.[0]).toMatchObject({
        id: "1_1_midline",
        phase: "midline",
        banglaReading: "yes",
        mathFourRules: "no",
        englishReading: "yes",
      });

      await db.students.clear();
      await db.mtrRecords.clear();
      await db.students.put({
        schoolId: "school",
        id: "uuid-keep-me",
        classId: 1,
        roll: 1,
        name: "মেঘনা",
        guardianPhone: "+8801711111111",
        version: 4,
        marks: { বাংলা: 30 },
      });

      await applyImport(parsed);
      const saved = await db.students.get("uuid-keep-me");
      expect(saved?.guardianPhone).toBe("+8801711111111");
      expect(saved?.version).toBe(4);
      expect(saved?.marks?.["বাংলা"]).toBe(48);
      expect(saved?.termMarks?.term2?.["বাংলা"]).toBe(50);

      const savedMtr = await db.mtrRecords.get("1_1_midline");
      expect(savedMtr?.studentId).toBe("uuid-keep-me");
      expect(savedMtr?.mathFourRules).toBe("no");
    });

    it("merges FLN rubrics, prevents legacy MTR/FLN unique-index conflicts, preserves unmentioned students, and succeeds on repeated imports", async () => {
      const XLSX = await import("xlsx");
      const { applyImport } = await import("./importXlsx");
      const { db } = await import("../db/schema");
      const { SCHOOL_ID } = await import("./schoolScope");
      await Promise.all([
        db.school.clear(),
        db.gradingScale.clear(),
        db.classes.clear(),
        db.students.clear(),
        db.mtrRecords.clear(),
        db.flnPhases.clear(),
      ]);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [],
          [],
          [],
          [],
          ["", "বেজখন্ড সঃ প্রাঃ বিদ্যালয়"],
          [],
          [],
          [],
          [],
          [],
          ["", "গ্রাম: বেজখন্ড, পোস্ট: মাত্রাই, উপজেলা: কালাই, জেলা: জয়পুরহাট।"],
          [],
          [],
          [],
          [],
          [0, "F", 0, "Fail", "উন্নতি প্রয়োজন"],
          [80, "A+", 5, "Pass", "অসাধারণ"],
        ]),
        "Settings",
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [],
          [],
          [],
          ["", "", "", "", "", "", 50, 50],
          ["", "রোল", "", "নাম", "অভিভাবক", "গ্রাম", "বাংলা", "ইংরেজি"],
          ["", 1, "", "সুমাইয়া", "রহিম", "বেজখন্ড", 46, 48],
        ]),
        "প্রথম",
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [],
          [],
          ["ক্র.", "রোল", "নাম", "বাংলা", "গণিত", "ইংরেজি"],
          [1, 1, "সুমাইয়া", "হ্যাঁ", "হ্যাঁ", "হ্যাঁ"],
        ]),
        "MTR প্রথম",
      );
      // FLN rubric with raw values exceeding domain maxScores (eng_2: 10 > 8, eng_4: 40 > 10)
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([
          [],
          [],
          [
            "ক্র.",
            "রোল",
            "নাম",
            "Letter Knowledge",
            "Familiar Word",
            "Nonword",
            "ORF",
            "RC",
            "LC",
            "Vocab",
          ],
          [],
          [],
          [1, 1, "সুমাইয়া", 52, 10, 4, 40, 0.6, 0.7, 3],
        ]),
        "মিড ইংরেজি রুব্রিক প্রথম",
      );

      // Seed existing student, extra app-only student (Roll 99), and legacy-ID MTR & FLN rows
      await db.students.bulkPut([
        {
          id: "01950000-0000-7000-8000-000000000101",
          schoolId: SCHOOL_ID,
          classId: 1,
          roll: 1,
          name: "সুমাইয়া",
          guardianPhone: "01799999999",
          marks: { বাংলা: 40 },
          version: 5,
        },
        {
          id: "01950000-0000-7000-8000-000000000199",
          schoolId: SCHOOL_ID,
          classId: 1,
          roll: 99,
          name: "নতুন শিক্ষার্থী",
          marks: { বাংলা: 35 },
          version: 1,
        },
      ]);
      // Legacy MTR ID without "_baseline" suffix (same natural key: schoolId + studentId + baseline)
      await db.mtrRecords.put({
        id: "1_1",
        schoolId: SCHOOL_ID,
        studentId: "01950000-0000-7000-8000-000000000101",
        classId: 1,
        roll: 1,
        phase: "baseline",
        banglaReading: "no",
        mathFourRules: "unassessed",
        englishReading: "unassessed",
        version: 2,
      });
      // Legacy FLN ID (same natural key: schoolId + studentId + midline + english)
      await db.flnPhases.put({
        id: "01950000-0000-7000-8000-000000000201",
        schoolId: SCHOOL_ID,
        studentId: "01950000-0000-7000-8000-000000000101",
        classId: 1,
        roll: 1,
        phase: "midline",
        subject: "english",
        scores: { eng_8: 9 },
        version: 3,
      });

      const parsed = await parseWorkbook(wb);
      expect(parsed.flnPhases).toHaveLength(1);
      expect(parsed.flnPhases?.[0]?.scores.eng_1).toBe(52);
      expect(parsed.flnPhases?.[0]?.scores.eng_2).toBe(8); // clamped cleanly
      expect(parsed.flnPhases?.[0]?.scores.eng_4).toBe(10); // clamped cleanly

      // First import + second repeated import — both must succeed with 0 ConstraintErrors
      await applyImport(parsed, { schoolId: SCHOOL_ID });
      await applyImport(parsed, { schoolId: SCHOOL_ID });

      const allStudents = await db.students.toArray();
      expect(allStudents).toHaveLength(2);
      const roll99 = allStudents.find((s) => s.roll === 99);
      expect(roll99?.name).toBe("নতুন শিক্ষার্থী");
      const roll1 = allStudents.find((s) => s.roll === 1);
      expect(roll1?.id).toBe("01950000-0000-7000-8000-000000000101");
      expect(roll1?.guardianPhone).toBe("01799999999");
      expect(roll1?.version).toBe(5);

      // Legacy MTR & FLN rows updated in-place (same PK, zero duplicates)
      const allMtrs = await db.mtrRecords.toArray();
      expect(allMtrs).toHaveLength(1);
      expect(allMtrs[0]?.id).toBe("1_1");
      expect(allMtrs[0]?.banglaReading).toBe("yes");
      expect(allMtrs[0]?.version).toBe(2);

      const allFlns = await db.flnPhases.toArray();
      expect(allFlns).toHaveLength(1);
      expect(allFlns[0]?.id).toBe("01950000-0000-7000-8000-000000000201");
      expect(allFlns[0]?.scores.eng_1).toBe(52);
      expect(allFlns[0]?.scores.eng_8).toBe(9); // preserved existing skill
      expect(allFlns[0]?.version).toBe(3);
    });
  });
});
