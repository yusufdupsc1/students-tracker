import {
  getFLSkills,
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "./flnSkills";
import { toBn } from "./numerals";
import { sanitizeSpreadsheetCell } from "./tabulationExport";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

export interface FlnExportParams {
  readonly schoolName?: string | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly flnRecords: readonly FLNPhaseRecord[];
  readonly subject: FLNSubject;
  readonly phase: FLNPhase;
}

export interface FlnSheetData {
  readonly titleRow: readonly (string | number)[];
  readonly metaRow: readonly (string | number)[];
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly summaryRows: readonly (readonly (string | number)[])[];
  readonly fileName: string;
}

function competencyBand(pct: number | null): string {
  if (pct == null) return "অমূল্যায়িত";
  if (pct >= 80) return "উত্তম (A)";
  if (pct >= 60) return "মধ্যম (B)";
  return "সহায়তা প্রয়োজন (C/D)";
}

/**
 * Builds official FLN 10-skill Class Competency Report rows & skill mastery summary for `.xlsx`.
 */
export function buildFlnSheetData({
  schoolName,
  classConfig,
  students,
  flnRecords,
  subject,
  phase,
}: FlnExportParams): FlnSheetData {
  const skills = getFLSkills(subject);
  const totalFull = skills.reduce((sum, sk) => sum + sk.maxScore, 0);
  const subjectBn = SUBJECT_LABELS[subject];
  const phaseBn = PHASE_LABELS[phase];
  const school = schoolName || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";

  const classStudents = [...students]
    .filter((s) => s.classId === classConfig.id)
    .sort((a, b) => a.roll - b.roll);

  const recordByStudent = new Map<string, FLNPhaseRecord>();
  for (const r of flnRecords) {
    if (
      r.classId === classConfig.id &&
      r.subject === subject &&
      r.phase === phase
    ) {
      recordByStudent.set(r.studentId, r);
    }
  }

  const skillHeaders = skills.map((sk) => `${sk.label} (${toBn(sk.maxScore)})`);

  const headers = [
    "রোল",
    "শিক্ষার্থীর নাম",
    ...skillHeaders,
    `মোট (/${toBn(totalFull)})`,
    "শতকরা (%)",
    "দক্ষতার স্তর",
    "দুর্বল দক্ষতা (<৬০%)",
  ];

  let assessedCount = 0;
  let pctSum = 0;
  let needSupportCount = 0;
  const skillTotals = skills.map(() => ({ sum: 0, count: 0 }));

  const rows: (string | number)[][] = classStudents.map((student) => {
    const rec = recordByStudent.get(student.id);
    const scoreCells: (string | number)[] = [];
    const weakSkills: string[] = [];
    let obtained = 0;
    let enteredSkills = 0;

    skills.forEach((sk, idx) => {
      const val = rec?.scores?.[sk.key];
      if (typeof val === "number" && Number.isFinite(val)) {
        scoreCells.push(val);
        obtained += val;
        enteredSkills += 1;
        const stat = skillTotals[idx]!;
        stat.sum += (val / sk.maxScore) * 100;
        stat.count += 1;
        if ((val / sk.maxScore) * 100 < 60) {
          weakSkills.push(sk.label);
        }
      } else {
        scoreCells.push("—");
      }
    });

    const pct =
      enteredSkills > 0 && totalFull > 0
        ? Number(((obtained / totalFull) * 100).toFixed(1))
        : null;

    if (pct != null) {
      assessedCount += 1;
      pctSum += pct;
      if (pct < 60) needSupportCount += 1;
    }

    return [
      student.roll,
      sanitizeSpreadsheetCell(student.name),
      ...scoreCells,
      enteredSkills > 0 ? Math.round(obtained) : "—",
      pct != null ? pct : "—",
      competencyBand(pct),
      weakSkills.length > 0
        ? weakSkills.join(", ")
        : enteredSkills > 0
          ? "নেই"
          : "—",
    ];
  });

  const classAvgPct =
    assessedCount > 0 ? Number((pctSum / assessedCount).toFixed(1)) : 0;

  const titleRow = [
    sanitizeSpreadsheetCell(
      `${school} — FLN দক্ষতা মূল্যায়ন রিপোর্ট (${classConfig.name} • ${subjectBn} • ${phaseBn})`,
    ),
  ];
  const metaRow = [
    `মোট দক্ষতা: ${toBn(skills.length)}টি | পূর্ণমান: ${toBn(totalFull)} | মানদণ্ড: উত্তম ≥৮০%, মধ্যম ৬০–৭৯%, সহায়তা প্রয়োজন <৬০%`,
  ];

  const summaryRows: (string | number)[][] = [
    ["বিবরণ", "মান"],
    ["বিদ্যালয়ের নাম", sanitizeSpreadsheetCell(school)],
    ["শ্রেণি", classConfig.name],
    ["বিষয়", subjectBn],
    ["পর্যায়", phaseBn],
    ["মোট শিক্ষার্থী", classStudents.length],
    ["মূল্যায়িত শিক্ষার্থী", assessedCount],
    ["অমূল্যায়িত শিক্ষার্থী", classStudents.length - assessedCount],
    ["শ্রেণির গড় দক্ষতা (%)", classAvgPct],
    ["সহায়তা প্রয়োজন (<৬০%)", needSupportCount],
    [],
    ["দক্ষতাভিত্তিক গড় অর্জন", "গড় (%)"],
    ...skills.map((sk, idx) => {
      const stat = skillTotals[idx]!;
      const avg =
        stat.count > 0 ? Number((stat.sum / stat.count).toFixed(1)) : 0;
      return [`${sk.label} (পূর্ণমান ${toBn(sk.maxScore)})`, avg];
    }),
  ];

  const fileName = `fln-class-${classConfig.id}-${subject}-${phase}.xlsx`;
  return { titleRow, metaRow, headers, rows, summaryRows, fileName };
}

/**
 * Dynamically loads SheetJS (`xlsx`) and downloads the 2-sheet FLN Competency Report `.xlsx`.
 */
export async function exportFlnReportXlsx(
  params: FlnExportParams,
): Promise<string> {
  const XLSX = await import("xlsx");
  const data = buildFlnSheetData(params);

  const mainAoa: (string | number)[][] = [
    [...data.titleRow],
    [...data.metaRow],
    [],
    [...data.headers],
    ...data.rows.map((r) => [...r]),
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(mainAoa);
  wsMain["!cols"] = data.headers.map((h, idx) => ({
    wch:
      idx === 1
        ? 22
        : idx === data.headers.length - 1
          ? 28
          : Math.max(10, Math.min(22, h.length + 3)),
  }));

  const wsSummary = XLSX.utils.aoa_to_sheet(
    data.summaryRows.map((r) => [...r]),
  );
  wsSummary["!cols"] = [{ wch: 32 }, { wch: 24 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "FLN দক্ষতা রিপোর্ট");
  XLSX.utils.book_append_sheet(wb, wsSummary, "FLN সারসংক্ষেপ");
  XLSX.writeFile(wb, data.fileName);

  return data.fileName;
}
