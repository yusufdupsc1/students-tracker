import {
  getClassAssessmentPolicy,
  getStudentTermSplit,
  getSubjectMarkSplit,
  NCTB_2026_ATTENDANCE_MIN_PERCENT,
} from "./assessmentSplit";
import { computeStudentAttendanceRate } from "./attendance";
import {
  calculateAnnualSummary,
  calculateAverage,
  calculateResult,
  calculateTotal,
  lookupGpaAndGrade,
} from "./calculations";
import { toBn } from "./numerals";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
  TermKey,
} from "../types";

export type TabulationTerm = TermKey | "annual";

const TERM_TITLES: Record<TabulationTerm, string> = {
  term1: "১ম প্রান্তিক",
  term2: "২য় প্রান্তিক",
  term3: "৩য় প্রান্তিক",
  annual: "বার্ষিক গড়",
};

const RESULT_LABELS: Record<string, string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

/**
 * Neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) in string cells.
 */
export function sanitizeSpreadsheetCell(
  value: string | number,
): string | number {
  if (typeof value === "number") return value;
  const trimmed = value.trim();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

export interface TabulationExportParams {
  readonly school: School;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly scale: GradingScaleRow[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly ranks: Readonly<Record<string, number>>;
  readonly term: TabulationTerm;
}

export interface TabulationSheetData {
  readonly titleRow: readonly (string | number)[];
  readonly metaRow: readonly (string | number)[];
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly summaryRows: readonly (readonly (string | number)[])[];
  readonly fileName: string;
}

/**
 * Builds official NCTB 2026 Class Tabulation Sheet rows and class summary metrics
 * ready for `.xlsx` workbook generation.
 */
export function buildTabulationSheetData({
  school,
  classConfig,
  students,
  scale,
  attendanceRecords,
  ranks,
  term,
}: TabulationExportParams): TabulationSheetData {
  const activeSubjects = classConfig.subjects.filter((s) => s.fullMarks > 0);
  const totalFullMarks = activeSubjects.reduce(
    (sum, s) => sum + s.fullMarks,
    0,
  );
  const policy = getClassAssessmentPolicy(classConfig.id);
  const isAnnual = term === "annual";
  const termTitle = TERM_TITLES[term];

  const subjectHeaders: string[] = [];
  if (isAnnual) {
    subjectHeaders.push("১ম প্রান্তিক (%)", "২য় প্রান্তিক (%)", "৩য় প্রান্তিক (%)");
  } else {
    for (const subj of activeSubjects) {
      const split = getSubjectMarkSplit(
        subj.fullMarks,
        classConfig.id,
        subj.name,
      );
      if (split.formativeOnly) {
        subjectHeaders.push(
          `${subj.name} (ধারাবাহিক ${toBn(split.formativeFull)})`,
        );
      } else {
        subjectHeaders.push(
          `${subj.name} (গাঠনিক ${toBn(split.formativeFull)})`,
          `${subj.name} (সামষ্টিক ${toBn(split.summativeFull)})`,
          `${subj.name} (মোট ${toBn(split.totalFull)})`,
        );
      }
    }
  }

  const headers = [
    "রোল",
    "শিক্ষার্থীর নাম",
    "অভিভাবকের নাম",
    "মোবাইল",
    "উপস্থিতি (%)",
    ...subjectHeaders,
    isAnnual ? "বার্ষিক মোট (সমতুল্য)" : `মোট নম্বর (/${toBn(totalFullMarks)})`,
    "গড় (%)",
    "জিপিএ",
    "গ্রেড",
    "মেধাক্রম",
    "ফলাফল",
    "মন্তব্য / এনসিটিবি সতর্কতা",
  ];

  let passCount = 0;
  let failCount = 0;
  let incompleteCount = 0;
  let lowAttendanceCount = 0;
  let attendanceSum = 0;
  let attendanceCount = 0;
  let highestAvg = 0;

  const rows: (string | number)[][] = students.map((student) => {
    const stRecords = attendanceRecords.filter(
      (r) => r.studentId === student.id,
    );
    const att = computeStudentAttendanceRate(student, stRecords).pct;
    if (att != null) {
      attendanceSum += att;
      attendanceCount += 1;
      if (att < NCTB_2026_ATTENDANCE_MIN_PERCENT) lowAttendanceCount += 1;
    }

    const annual = isAnnual
      ? calculateAnnualSummary(student, classConfig, scale, school.termWeights)
      : null;

    const total = isAnnual
      ? Math.round(((annual?.weightedAvgPct ?? 0) / 100) * totalFullMarks)
      : calculateTotal(student, classConfig, term);
    const avgPct = isAnnual
      ? (annual?.weightedAvgPct ?? 0)
      : calculateAverage(student, classConfig, term);
    const { gpa, grade } =
      isAnnual && annual ? annual : lookupGpaAndGrade(avgPct, scale);
    const resultKey =
      isAnnual && annual
        ? annual.result
        : calculateResult(
            student,
            classConfig,
            scale,
            isAnnual ? undefined : term,
          );

    if (resultKey === "Pass") passCount += 1;
    else if (resultKey === "Fail") failCount += 1;
    else incompleteCount += 1;
    if (avgPct > highestAvg) highestAvg = avgPct;

    const subjectCells: (string | number)[] = [];
    if (isAnnual && annual) {
      subjectCells.push(
        annual.term1Pct != null ? Number(annual.term1Pct.toFixed(1)) : "—",
        annual.term2Pct != null ? Number(annual.term2Pct.toFixed(1)) : "—",
        annual.term3Pct != null ? Number(annual.term3Pct.toFixed(1)) : "—",
      );
    } else if (!isAnnual) {
      const termMarks =
        student.termMarks?.[term] ?? (term === "term1" ? student.marks : {});
      const termSplitMap = getStudentTermSplit(student, term);
      for (const subj of activeSubjects) {
        const split = getSubjectMarkSplit(
          subj.fullMarks,
          classConfig.id,
          subj.name,
        );
        const totalVal = termMarks[subj.name];
        const comp = termSplitMap[subj.name];
        if (split.formativeOnly) {
          const v = comp?.formative ?? totalVal;
          subjectCells.push(typeof v === "number" ? v : "—");
        } else {
          subjectCells.push(
            typeof comp?.formative === "number" ? comp.formative : "—",
            typeof comp?.summative === "number" ? comp.summative : "—",
            typeof totalVal === "number" ? totalVal : "—",
          );
        }
      }
    }

    const warnings: string[] = [];
    if (student.specialNeeds) {
      warnings.push("বিশেষ চাহিদা (৩৩% পাস)");
    }
    if (att != null && att < NCTB_2026_ATTENDANCE_MIN_PERCENT) {
      warnings.push("উপস্থিতি < ৮৫%");
    }
    if (resultKey === "Incomplete") {
      warnings.push("নম্বর অসম্পূর্ণ");
    }

    return [
      student.roll,
      sanitizeSpreadsheetCell(student.name),
      sanitizeSpreadsheetCell(student.guardian || "—"),
      sanitizeSpreadsheetCell(student.phone || "—"),
      att != null ? att : "—",
      ...subjectCells,
      Math.round(total),
      Number(avgPct.toFixed(1)),
      Number(gpa.toFixed(2)),
      grade,
      ranks[student.id] ?? "—",
      RESULT_LABELS[resultKey] ?? resultKey,
      warnings.length > 0 ? warnings.join(", ") : "স্বাভাবিক",
    ];
  });

  const evaluatedCount = passCount + failCount;
  const passRatePct =
    evaluatedCount > 0
      ? Number(((passCount / evaluatedCount) * 100).toFixed(1))
      : 0;
  const avgAttendance =
    attendanceCount > 0
      ? Number((attendanceSum / attendanceCount).toFixed(1))
      : 0;

  const titleRow = [
    sanitizeSpreadsheetCell(
      `${school.name} — শ্রেণিভিত্তিক ট্যাবুলেশন শিট (${classConfig.name} • ${termTitle})`,
    ),
  ];
  const metaRow = [
    sanitizeSpreadsheetCell(
      `EIIN: ${school.eiin || "110540"} | শিক্ষাবর্ষ: ${school.academicYear || "2026"} | নীতি: ${policy.labelBn}`,
    ),
  ];

  const summaryRows: (string | number)[][] = [
    ["বিবরণ", "মান"],
    ["বিদ্যালয়ের নাম", sanitizeSpreadsheetCell(school.name)],
    ["শ্রেণি", classConfig.name],
    ["মূল্যায়ন পর্ব", termTitle],
    ["মোট শিক্ষার্থী", students.length],
    ["উত্তীর্ণ", passCount],
    ["অনুত্তীর্ণ", failCount],
    ["অসম্পূর্ণ", incompleteCount],
    ["পাসের হার (%)", passRatePct],
    ["সর্বোচ্চ গড় (%)", Number(highestAvg.toFixed(1))],
    ["গড় উপস্থিতি (%)", avgAttendance],
    ["৮৫%-এর কম উপস্থিতি (জন)", lowAttendanceCount],
  ];

  const safeYear = (school.academicYear || "2026").replace(
    /[^0-9a-zA-Z_-]/g,
    "",
  );
  const fileName = `tabulation-class-${classConfig.id}-${term}-${safeYear}.xlsx`;

  return { titleRow, metaRow, headers, rows, summaryRows, fileName };
}

/**
 * Dynamically loads SheetJS (`xlsx`) and downloads a 2-sheet Excel Tabulation Sheet.
 */
export async function exportTabulationSheetXlsx(
  params: TabulationExportParams,
): Promise<string> {
  const XLSX = await import("xlsx");
  const data = buildTabulationSheetData(params);

  const mainAoa: (string | number)[][] = [
    [...data.titleRow],
    [...data.metaRow],
    [],
    [...data.headers],
    ...data.rows.map((r) => [...r]),
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(mainAoa);
  wsMain["!cols"] = data.headers.map((h, idx) => ({
    wch: idx === 1 || idx === 2 ? 22 : Math.max(12, Math.min(26, h.length + 4)),
  }));

  const wsSummary = XLSX.utils.aoa_to_sheet(
    data.summaryRows.map((r) => [...r]),
  );
  wsSummary["!cols"] = [{ wch: 28 }, { wch: 28 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "ট্যাবুলেশন শিট");
  XLSX.utils.book_append_sheet(wb, wsSummary, "শ্রেণি সারসংক্ষেপ");
  XLSX.writeFile(wb, data.fileName);

  return data.fileName;
}
