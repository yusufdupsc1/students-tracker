import {
  calculateAverage,
  calculateMeritRank,
  calculateResult,
  calculateTotal,
  getActiveSubjects,
  getStudentTermMarks,
  lookupGpaAndGrade,
} from "./calculations";
import { getFlnSkills, type FLNSubject } from "../domain/flnRubrics";
import { sanitizeSpreadsheetCell } from "./tabulationExport";
import type {
  ClassConfig,
  FLNPhase,
  FLNPhaseRecord,
  GradingScaleRow,
  MTRRecord,
  MTRSkillStatus,
  School,
  Student,
  TermKey,
} from "../types";

const CLASS_SHEET_NAMES: ReadonlyArray<readonly [string, number]> = [
  ["প্রথম", 1],
  ["দ্বিতীয়", 2],
  ["তৃতীয়", 3],
  ["চতুর্থ", 4],
  ["পঞ্চম", 5],
];

const EXTRA_TERMS: ReadonlyArray<{
  prefix: string;
  termKey: Exclude<TermKey, "term1">;
}> = [
  { prefix: "২য় ", termKey: "term2" },
  { prefix: "৩য় ", termKey: "term3" },
];

const MTR_PHASES: ReadonlyArray<{
  prefix: string;
  phase: NonNullable<MTRRecord["phase"]>;
}> = [
  { prefix: "MTR ", phase: "baseline" },
  { prefix: "MTR ২য় ", phase: "midline" },
  { prefix: "MTR ৩য় ", phase: "endline" },
];

const FLN_PHASES: ReadonlyArray<{ prefix: string; phase: FLNPhase }> = [
  { prefix: "", phase: "baseline" },
  { prefix: "মিড ", phase: "midline" },
  { prefix: "এন্ড ", phase: "endline" },
];

const FLN_SUBJECTS: ReadonlyArray<{ label: string; subject: FLNSubject }> = [
  { label: "বাংলা রুব্রিক ", subject: "bangla" },
  { label: "ইংরেজি রুব্রিক ", subject: "english" },
  { label: "গণিত রুব্রিক ", subject: "math" },
];

const RESULT_LABELS: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

function formatMtrSkill(status: MTRSkillStatus): string {
  if (status === "yes") return "হ্যাঁ";
  if (status === "no") return "না";
  return "";
}

function formatSchoolAddress(school: School): string {
  const parts: string[] = [];
  if (school.village) parts.push(`গ্রাম: ${school.village}`);
  if (school.postOffice) parts.push(`ডাকঘর: ${school.postOffice}`);
  if (school.upazila) parts.push(`উপজেলা: ${school.upazila}`);
  if (school.district) parts.push(`জেলা: ${school.district}`);
  return parts.join(", ");
}

export interface MasterWorkbookExportParams {
  readonly school: School;
  readonly classes: readonly ClassConfig[];
  readonly students: readonly Student[];
  readonly gradingScale: readonly GradingScaleRow[];
  readonly mtrRecords?: readonly MTRRecord[];
  readonly flnPhases?: readonly FLNPhaseRecord[];
}

export interface MasterWorkbookBuildResult {
  readonly sheetCount: number;
  readonly studentCount: number;
  readonly mtrCount: number;
  readonly flnCount: number;
  readonly fileName: string;
}

type XlsxModule = typeof import("xlsx");

function buildClassTermSheet(
  XLSX: XlsxModule,
  schoolName: string,
  classConfig: ClassConfig,
  classStudents: Student[],
  scale: GradingScaleRow[],
  term: TermKey,
  termTitle: string,
) {
  const subjects = classConfig.subjects;
  const ranks = calculateMeritRank(classStudents, classConfig, term);
  const ws: Record<string, unknown> = {};

  const setCell = (r: number, c: number, v: string | number) => {
    const safe = sanitizeSpreadsheetCell(v);
    const addr = XLSX.utils.encode_cell({ r, c });
    ws[addr] = {
      t: typeof safe === "number" ? "n" : "s",
      v: safe,
    };
  };

  setCell(0, 1, schoolName);
  setCell(1, 1, `${classConfig.name} শ্রেণি • ${termTitle}`);

  // Row 3: fullMarks for each subject at c = 6 + i
  setCell(3, 5, "পূর্ণমান");
  subjects.forEach((subj, i) => {
    setCell(3, 6 + i, subj.fullMarks);
  });

  // Row 4: header row (leave blank gap after last subject so importXlsx stops cleanly)
  setCell(4, 0, "ক্রমিক");
  setCell(4, 1, "রোল");
  setCell(4, 3, "শিক্ষার্থীর নাম");
  setCell(4, 4, "অভিভাবকের নাম");
  setCell(4, 5, "গ্রাম");
  subjects.forEach((subj, i) => {
    setCell(4, 6 + i, subj.name);
  });

  const summaryStartCol = Math.max(16, 6 + subjects.length + 1);
  setCell(4, summaryStartCol, "মোট");
  setCell(4, summaryStartCol + 1, "গড় (%)");
  setCell(4, summaryStartCol + 2, "গ্রেড");
  // Column 19 (c=19) is parsed as attendance by importXlsx
  setCell(4, 19, "উপস্থিতি (%)");
  setCell(4, 20, "মেধাক্রম");
  setCell(4, 21, "ফলাফল");

  const sorted = [...classStudents].sort((a, b) => a.roll - b.roll);
  sorted.forEach((student, idx) => {
    const r = 5 + idx;
    const termMarks = getStudentTermMarks(student, term);
    setCell(r, 0, idx + 1);
    setCell(r, 1, student.roll);
    setCell(r, 3, student.name);
    if (student.guardian) setCell(r, 4, student.guardian);
    if (student.village) setCell(r, 5, student.village);

    subjects.forEach((subj, i) => {
      const m = termMarks[subj.name];
      if (m != null && Number.isFinite(m)) {
        setCell(r, 6 + i, m);
      }
    });

    const total = calculateTotal(student, classConfig, term);
    const avg = calculateAverage(student, classConfig, term);
    const res = calculateResult(student, classConfig, scale, term);
    const grade =
      res === "Incomplete" ? "—" : lookupGpaAndGrade(avg, scale).grade;

    setCell(r, summaryStartCol, Math.round(total * 10) / 10);
    setCell(r, summaryStartCol + 1, Math.round(avg * 10) / 10);
    setCell(r, summaryStartCol + 2, grade);
    if (student.attendance != null && Number.isFinite(student.attendance)) {
      setCell(r, 19, student.attendance);
    }
    const rank = ranks[student.id];
    if (rank != null && res !== "Incomplete") {
      setCell(r, 20, rank);
    }
    setCell(r, 21, RESULT_LABELS[res]);
  });

  const maxRow = Math.max(5, 4 + sorted.length);
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: maxRow, c: Math.max(21, summaryStartCol + 2) },
  });
  ws["!cols"] = [
    { wch: 7 },
    { wch: 7 },
    { wch: 3 },
    { wch: 24 },
    { wch: 20 },
    { wch: 16 },
    ...subjects.map(() => ({ wch: 12 })),
  ];
  return ws;
}

/**
 * Builds a complete, round-trip compatible multi-sheet Excel workbook containing:
 * - `সারসংক্ষেপ` (Executive school summary)
 * - `Settings` (School profile & grading scale at exact importXlsx coordinates)
 * - 5 Class Term 1 sheets (`প্রথম`..`পঞ্চম`)
 * - Term 2 & Term 3 sheets (`২য় ...`, `৩য় ...`) where marks exist
 * - MTR sheets (`MTR ...`) where records exist
 * - FLN rubric sheets where records exist
 */
export function buildMasterWorkbook(
  XLSX: XlsxModule,
  params: MasterWorkbookExportParams,
): {
  workbook: ReturnType<XlsxModule["utils"]["book_new"]>;
  meta: MasterWorkbookBuildResult;
} {
  const {
    school,
    classes,
    students,
    gradingScale,
    mtrRecords = [],
    flnPhases = [],
  } = params;

  const wb = XLSX.utils.book_new();
  const classMap = new Map<number, ClassConfig>(classes.map((c) => [c.id, c]));
  const scale = [...gradingScale].sort((a, b) => a.minPercent - b.minPercent);
  const studentsByClass = new Map<number, Student[]>();
  for (const s of students) {
    const arr = studentsByClass.get(s.classId);
    if (arr) arr.push(s);
    else studentsByClass.set(s.classId, [s]);
  }

  // 1. Executive Summary sheet ("সারসংক্ষেপ")
  const summaryRows: (string | number)[][] = [
    [sanitizeSpreadsheetCell(school.name || "সরকারি প্রাথমিক বিদ্যালয়")],
    [
      sanitizeSpreadsheetCell(
        `মাস্টার ফলাফল ও মূল্যায়ন ওয়ার্কবুক • শিক্ষাবর্ষ ${school.academicYear || "2026"} • তারিখ: ${new Date().toISOString().slice(0, 10)}`,
      ),
    ],
    [],
    [
      "শ্রেণি",
      "মোট শিক্ষার্থী",
      "১ম প্রান্তিক গড় (%)",
      "১ম প্রান্তিক পাসের হার (%)",
      "২য় প্রান্তিক গড় (%)",
      "৩য় প্রান্তিক গড় (%)",
    ],
  ];

  for (const [sheetName, classId] of CLASS_SHEET_NAMES) {
    const cc = classMap.get(classId);
    const list = studentsByClass.get(classId) ?? [];
    if (!cc) continue;
    const calcTermAvg = (term: TermKey) => {
      const avgs = list
        .filter((s) => calculateResult(s, cc, scale, term) !== "Incomplete")
        .map((s) => calculateAverage(s, cc, term));
      return avgs.length
        ? Math.round((avgs.reduce((a, b) => a + b, 0) / avgs.length) * 10) / 10
        : "—";
    };
    const t1Evaluated = list.filter(
      (s) => calculateResult(s, cc, scale, "term1") !== "Incomplete",
    );
    const t1Pass = t1Evaluated.filter(
      (s) => calculateResult(s, cc, scale, "term1") === "Pass",
    ).length;
    const t1PassRate = t1Evaluated.length
      ? Math.round((t1Pass / t1Evaluated.length) * 1000) / 10
      : "—";

    summaryRows.push([
      sheetName,
      list.length,
      calcTermAvg("term1"),
      t1PassRate,
      calcTermAvg("term2"),
      calcTermAvg("term3"),
    ]);
  }
  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  summaryWs["!cols"] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 24 },
    { wch: 20 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, summaryWs, "সারসংক্ষেপ");

  // 2. Settings sheet (exact coordinates parsed by importXlsx)
  const settingsWs: Record<string, unknown> = {};
  const setS = (r: number, c: number, v: string | number) => {
    const safe = sanitizeSpreadsheetCell(v);
    settingsWs[XLSX.utils.encode_cell({ r, c })] = {
      t: typeof safe === "number" ? "n" : "s",
      v: safe,
    };
  };
  setS(0, 0, "বিদ্যালয় সেটিংস ও গ্রেডিং স্কেল");
  setS(4, 0, "বিদ্যালয়ের নাম");
  setS(4, 1, school.name || "বেজখন্ড সঃ প্রাঃ বিদ্যালয়");
  setS(10, 0, "ঠিকানা");
  setS(10, 1, formatSchoolAddress(school));
  setS(14, 0, "ন্যূনতম (%)");
  setS(14, 1, "গ্রেড");
  setS(14, 2, "GPA");
  setS(14, 4, "মন্তব্য");

  scale.slice(0, 7).forEach((row, idx) => {
    const r = 15 + idx;
    setS(r, 0, row.minPercent);
    setS(r, 1, row.grade);
    setS(r, 2, row.gpa);
    setS(r, 4, row.remark || "");
  });
  settingsWs["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: 22, c: 5 },
  });
  settingsWs["!cols"] = [
    { wch: 18 },
    { wch: 36 },
    { wch: 10 },
    { wch: 4 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, settingsWs, "Settings");

  // 3. Primary Class sheets (Term 1)
  for (const [sheetName, classId] of CLASS_SHEET_NAMES) {
    const cc = classMap.get(classId) ?? {
      id: classId,
      name: sheetName,
      subjects: [],
    };
    const classStudents = studentsByClass.get(classId) ?? [];
    const ws = buildClassTermSheet(
      XLSX,
      school.name || "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
      cc,
      classStudents,
      scale,
      "term1",
      "১ম প্রান্তিক",
    );
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  // 4. Optional Term 2 & Term 3 sheets (only when marks exist)
  for (const { prefix, termKey } of EXTRA_TERMS) {
    const termTitle = termKey === "term2" ? "২য় প্রান্তিক" : "৩য় প্রান্তিক";
    for (const [sheetName, classId] of CLASS_SHEET_NAMES) {
      const cc = classMap.get(classId);
      if (!cc) continue;
      const classStudents = studentsByClass.get(classId) ?? [];
      const active = getActiveSubjects(cc);
      const hasTermMarks = classStudents.some((s) => {
        const tm = getStudentTermMarks(s, termKey);
        return active.some((subj) => tm[subj.name] != null);
      });
      if (!hasTermMarks) continue;
      const ws = buildClassTermSheet(
        XLSX,
        school.name || "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
        cc,
        classStudents,
        scale,
        termKey,
        termTitle,
      );
      XLSX.utils.book_append_sheet(wb, ws, `${prefix}${sheetName}`);
    }
  }

  // 5. Optional MTR sheets ("MTR প্রথম", "MTR ২য় প্রথম", "MTR ৩য় প্রথম")
  const studentNameMap = new Map<string, string>(
    students.map((s) => [`${s.classId}_${s.roll}`, s.name]),
  );
  for (const { prefix, phase } of MTR_PHASES) {
    for (const [sheetName, classId] of CLASS_SHEET_NAMES) {
      const records = mtrRecords
        .filter(
          (r) => r.classId === classId && (r.phase ?? "baseline") === phase,
        )
        .sort((a, b) => a.roll - b.roll);
      if (records.length === 0) continue;

      const mws: Record<string, unknown> = {};
      const setM = (r: number, c: number, v: string | number) => {
        const safe = sanitizeSpreadsheetCell(v);
        mws[XLSX.utils.encode_cell({ r, c })] = {
          t: typeof safe === "number" ? "n" : "s",
          v: safe,
        };
      };
      setM(0, 1, `${school.name || "বিদ্যালয়"} • MTR (${sheetName})`);
      setM(2, 1, "রোল");
      setM(2, 2, "শিক্ষার্থীর নাম");
      setM(2, 3, "বাংলা সাবলীল পঠন");
      setM(2, 4, "গণিত চার নিয়ম");
      setM(2, 5, "ইংরেজি পঠন");

      records.forEach((rec, idx) => {
        const r = 3 + idx;
        setM(r, 1, rec.roll);
        setM(r, 2, studentNameMap.get(`${classId}_${rec.roll}`) ?? "");
        const bn = formatMtrSkill(rec.banglaReading);
        const ma = formatMtrSkill(rec.mathFourRules);
        const en = formatMtrSkill(rec.englishReading);
        if (bn) setM(r, 3, bn);
        if (ma) setM(r, 4, ma);
        if (en) setM(r, 5, en);
      });
      mws["!ref"] = XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: 2 + records.length, c: 5 },
      });
      XLSX.utils.book_append_sheet(wb, mws, `${prefix}${sheetName}`);
    }
  }

  // 6. Optional FLN rubric sheets
  for (const { prefix: phasePrefix, phase } of FLN_PHASES) {
    for (const { label: subjLabel, subject } of FLN_SUBJECTS) {
      const skills = getFlnSkills(subject).slice(0, 7);
      for (const [sheetName, classId] of CLASS_SHEET_NAMES) {
        const records = flnPhases
          .filter(
            (r) =>
              r.classId === classId &&
              r.phase === phase &&
              r.subject === subject,
          )
          .sort((a, b) => a.roll - b.roll);
        if (records.length === 0) continue;

        const fws: Record<string, unknown> = {};
        const setF = (r: number, c: number, v: string | number) => {
          const safe = sanitizeSpreadsheetCell(v);
          fws[XLSX.utils.encode_cell({ r, c })] = {
            t: typeof safe === "number" ? "n" : "s",
            v: safe,
          };
        };
        setF(
          0,
          1,
          `${school.name || "বিদ্যালয়"} • ${phasePrefix}${subjLabel}${sheetName}`,
        );
        setF(2, 1, "রোল");
        setF(2, 2, "শিক্ষার্থীর নাম");
        skills.forEach((sk, i) => {
          setF(2, 3 + i, sk.label);
        });

        records.forEach((rec, idx) => {
          const r = 5 + idx;
          setF(r, 1, rec.roll);
          setF(r, 2, studentNameMap.get(`${classId}_${rec.roll}`) ?? "");
          skills.forEach((sk, i) => {
            const val = rec.scores?.[sk.key];
            if (val != null && Number.isFinite(val)) {
              setF(r, 3 + i, val);
            }
          });
        });

        fws["!ref"] = XLSX.utils.encode_range({
          s: { r: 0, c: 0 },
          e: { r: 4 + records.length, c: 3 + skills.length },
        });
        XLSX.utils.book_append_sheet(
          wb,
          fws,
          `${phasePrefix}${subjLabel}${sheetName}`,
        );
      }
    }
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const year = school.academicYear || "2026";
  const fileName = `BGPS_Result_System_${year}_${dateStamp}.xlsx`;

  return {
    workbook: wb,
    meta: {
      sheetCount: wb.SheetNames.length,
      studentCount: students.length,
      mtrCount: mtrRecords.length,
      flnCount: flnPhases.length,
      fileName,
    },
  };
}

/**
 * Dynamically imports SheetJS (`xlsx`) and downloads the complete school master workbook.
 * Keeps Initial Route JS budget unaffected (0 KB added to main bundle).
 */
export async function exportMasterWorkbookXlsx(
  params: MasterWorkbookExportParams,
): Promise<MasterWorkbookBuildResult> {
  const XLSX = await import("xlsx");
  const { workbook, meta } = buildMasterWorkbook(XLSX, params);
  XLSX.writeFile(workbook, meta.fileName);
  return meta;
}
