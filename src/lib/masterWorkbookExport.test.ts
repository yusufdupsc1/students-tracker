import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } from "../db/seed";
import type { FLNPhaseRecord, MTRRecord, School, Student } from "../types";
import { parseWorkbook } from "./importXlsx";
import { buildMasterWorkbook } from "./masterWorkbookExport";

describe("masterWorkbookExport round-trip", () => {
  it("exports School, 5 classes, Term 1-3, MTR, and FLN and re-imports with 0 issues", async () => {
    const school: School = {
      id: "school",
      name: "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
      village: "বেজখন্ড",
      postOffice: "মাত্রাই",
      upazila: "কালাই",
      district: "জয়পুরহাট",
      academicYear: "2026",
    };

    const students: Student[] = [
      {
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "আরিফ হোসেন",
        guardian: "আব্দুল করিম",
        village: "বেজখন্ড",
        attendance: 92,
        marks: { বাংলা: 88, English: 76, গণিত: 94 },
        termMarks: {
          term1: { বাংলা: 88, English: 76, গণিত: 94 },
          term2: { বাংলা: 90, English: 80, গণিত: 96 },
          term3: { বাংলা: 92, English: 84, গণিত: 98 },
        },
      },
      {
        id: "2_1",
        classId: 2,
        roll: 1,
        name: "মিম আক্তার",
        attendance: 85,
        marks: { বাংলা: 65, English: null, গণিত: 70 },
        termMarks: {
          term1: { বাংলা: 65, English: null, গণিত: 70 },
        },
      },
    ];

    const mtrRecords: MTRRecord[] = [
      {
        id: "1_1_baseline",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        banglaReading: "yes",
        mathFourRules: "yes",
        englishReading: "no",
      },
    ];

    const flnPhases: FLNPhaseRecord[] = [
      {
        id: "1_1_baseline_bangla",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: {
          bn_1: 3,
          bn_2: 2,
          bn_3: 3,
        },
      },
    ];

    const { workbook, meta } = buildMasterWorkbook(XLSX, {
      school,
      classes: DEFAULT_CLASSES,
      students,
      gradingScale: DEFAULT_GRADING_SCALE,
      mtrRecords,
      flnPhases,
    });

    expect(meta.studentCount).toBe(2);
    expect(meta.mtrCount).toBe(1);
    expect(meta.flnCount).toBe(1);
    expect(workbook.SheetNames).toContain("সারসংক্ষেপ");
    expect(workbook.SheetNames).toContain("Settings");
    expect(workbook.SheetNames).toContain("প্রথম");
    expect(workbook.SheetNames).toContain("২য় প্রথম");
    expect(workbook.SheetNames).toContain("৩য় প্রথম");
    expect(workbook.SheetNames).toContain("MTR প্রথম");
    expect(workbook.SheetNames).toContain("বাংলা রুব্রিক প্রথম");

    // Round-trip through parseWorkbook!
    const parsed = await parseWorkbook(workbook);
    expect(parsed.issues).toEqual([]);
    expect(parsed.school.name).toBe("বেজখন্ড সঃ প্রাঃ বিদ্যালয়");
    expect(parsed.classes).toHaveLength(5);
    expect(parsed.students).toHaveLength(2);

    const s1 = parsed.students.find((s) => s.id === "1_1");
    expect(s1?.marks["বাংলা"]).toBe(88);
    expect(s1?.termMarks?.term2?.["গণিত"]).toBe(96);
    expect(s1?.termMarks?.term3?.["English"]).toBe(84);
    expect(s1?.attendance).toBe(92);

    // Blank mark stays null (never coerced to 0)
    const s2 = parsed.students.find((s) => s.id === "2_1");
    expect(s2?.marks["English"]).toBeNull();

    // MTR & FLN round-trip cleanly
    expect(parsed.mtrRecords).toHaveLength(1);
    expect(parsed.mtrRecords?.[0]?.banglaReading).toBe("yes");
    expect(parsed.mtrRecords?.[0]?.englishReading).toBe("no");
    expect(parsed.flnPhases).toHaveLength(1);
    expect(parsed.flnPhases?.[0]?.subject).toBe("bangla");
  });
});
