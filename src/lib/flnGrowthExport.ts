import {
  getFLSkills,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "./flnSkills";
import { toBn } from "./numerals";
import { sanitizeSpreadsheetCell } from "./tabulationExport";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

export interface FlnGrowthExportParams {
  readonly schoolName?: string | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly flnRecords: readonly FLNPhaseRecord[];
  readonly subject: FLNSubject;
}

export interface FlnGrowthSheetData {
  readonly titleRow: readonly (string | number)[];
  readonly metaRow: readonly (string | number)[];
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly summaryRows: readonly (readonly (string | number)[])[];
  readonly fileName: string;
}

function calcPhasePct(
  rec: FLNPhaseRecord | undefined,
  skills: ReturnType<typeof getFLSkills>,
  totalFull: number,
): number | null {
  if (!rec || totalFull <= 0) return null;
  let sum = 0;
  let entered = 0;
  for (const sk of skills) {
    const val = rec.scores?.[sk.key];
    if (typeof val === "number" && Number.isFinite(val)) {
      sum += val;
      entered += 1;
    }
  }
  if (entered === 0) return null;
  return Number(((sum / totalFull) * 100).toFixed(1));
}

function growthStatusLabel(delta: number | null): string {
  if (delta == null) return "অসম্পূর্ণ (তুলনাযোগ্য নয়)";
  if (delta > 0) return "উন্নতি হয়েছে";
  if (delta === 0) return "অপরিবর্তিত";
  return "অবনতি (মনোযোগ দিন)";
}

function latestBandLabel(pct: number | null): string {
  if (pct == null) return "অমূল্যায়িত";
  if (pct >= 80) return "উত্তম (A)";
  if (pct >= 60) return "মধ্যম (B)";
  return "সহায়তা প্রয়োজন (C/D)";
}

/**
 * Builds 2-sheet FLN Baseline -> Midline -> Endline Growth (Delta) report data for `.xlsx`.
 */
export function buildFlnGrowthSheetData({
  schoolName,
  classConfig,
  students,
  flnRecords,
  subject,
}: FlnGrowthExportParams): FlnGrowthSheetData {
  const skills = getFLSkills(subject);
  const totalFull = skills.reduce((sum, sk) => sum + sk.maxScore, 0);
  const subjectBn = SUBJECT_LABELS[subject];
  const school = schoolName || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";

  const classStudents = [...students]
    .filter((s) => s.classId === classConfig.id)
    .sort((a, b) => (a.roll || 0) - (b.roll || 0));

  const recMap = new Map<string, FLNPhaseRecord>();
  for (const r of flnRecords) {
    if (r.classId === classConfig.id && r.subject === subject) {
      recMap.set(`${r.studentId}:${r.phase}`, r);
    }
  }

  const getRec = (studentId: string, phase: FLNPhase) =>
    recMap.get(`${studentId}:${phase}`);

  const headers = [
    "রোল",
    "শিক্ষার্থীর নাম",
    "বেসলাইন (%)",
    "মিডলাইন (%)",
    "এন্ডলাইন (%)",
    "অগ্রগতি (Δ%)",
    "অগ্রগতির অবস্থা",
    "সর্বশেষ দক্ষতার স্তর",
  ];

  const phaseAgg: Record<FLNPhase, { sum: number; count: number }> = {
    baseline: { sum: 0, count: 0 },
    midline: { sum: 0, count: 0 },
    endline: { sum: 0, count: 0 },
  };
  let improvedCount = 0;
  let stalledOrDeclinedCount = 0;

  const skillPhaseAgg = skills.map(() => ({
    baseSum: 0,
    baseCount: 0,
    endSum: 0,
    endCount: 0,
  }));

  const rows: (string | number)[][] = classStudents.map((student) => {
    const baseRec = getRec(student.id, "baseline");
    const midRec = getRec(student.id, "midline");
    const endRec = getRec(student.id, "endline");

    const basePct = calcPhasePct(baseRec, skills, totalFull);
    const midPct = calcPhasePct(midRec, skills, totalFull);
    const endPct = calcPhasePct(endRec, skills, totalFull);

    if (basePct != null) {
      phaseAgg.baseline.sum += basePct;
      phaseAgg.baseline.count += 1;
    }
    if (midPct != null) {
      phaseAgg.midline.sum += midPct;
      phaseAgg.midline.count += 1;
    }
    if (endPct != null) {
      phaseAgg.endline.sum += endPct;
      phaseAgg.endline.count += 1;
    }

    skills.forEach((sk, idx) => {
      const agg = skillPhaseAgg[idx]!;
      const bVal = baseRec?.scores?.[sk.key];
      if (typeof bVal === "number" && Number.isFinite(bVal)) {
        agg.baseSum += (bVal / sk.maxScore) * 100;
        agg.baseCount += 1;
      }
      const eVal = endRec?.scores?.[sk.key];
      if (typeof eVal === "number" && Number.isFinite(eVal)) {
        agg.endSum += (eVal / sk.maxScore) * 100;
        agg.endCount += 1;
      }
    });

    const latestAfterBase = endPct ?? midPct;
    const delta =
      basePct != null && latestAfterBase != null
        ? Number((latestAfterBase - basePct).toFixed(1))
        : null;

    if (delta != null) {
      if (delta > 0) improvedCount += 1;
      else stalledOrDeclinedCount += 1;
    }

    const latestAny = endPct ?? midPct ?? basePct;

    return [
      student.roll,
      sanitizeSpreadsheetCell(student.name),
      basePct != null ? basePct : "—",
      midPct != null ? midPct : "—",
      endPct != null ? endPct : "—",
      delta != null ? (delta > 0 ? `+${delta}` : delta) : "—",
      growthStatusLabel(delta),
      latestBandLabel(latestAny),
    ];
  });

  const avgOf = (p: FLNPhase) =>
    phaseAgg[p].count > 0
      ? Number((phaseAgg[p].sum / phaseAgg[p].count).toFixed(1))
      : null;

  const avgBase = avgOf("baseline");
  const avgMid = avgOf("midline");
  const avgEnd = avgOf("endline");
  const classDelta =
    avgBase != null && (avgEnd ?? avgMid) != null
      ? Number(((avgEnd ?? avgMid)! - avgBase).toFixed(1))
      : null;

  const titleRow = [
    sanitizeSpreadsheetCell(
      `${school} — FLN পর্যায়ভিত্তিক অগ্রগতি (Growth/Delta) রিপোর্ট (${classConfig.name} • ${subjectBn})`,
    ),
  ];
  const metaRow = [
    `বেসলাইন বনাম মিডলাইন/এন্ডলাইন তুলনা | মোট দক্ষতা: ${toBn(skills.length)}টি (পূর্ণমান ${toBn(totalFull)})`,
  ];

  const summaryRows: (string | number)[][] = [
    ["বিবরণ", "বেসলাইন", "মিডলাইন", "এন্ডলাইন", "অগ্রগতি (Δ%)"],
    ["বিদ্যালয়ের নাম", sanitizeSpreadsheetCell(school), "", "", ""],
    ["শ্রেণি ও বিষয়", `${classConfig.name} — ${subjectBn}`, "", "", ""],
    ["মোট শিক্ষার্থী", classStudents.length, "", "", ""],
    [
      "মূল্যায়িত শিক্ষার্থী",
      phaseAgg.baseline.count,
      phaseAgg.midline.count,
      phaseAgg.endline.count,
      "",
    ],
    [
      "শ্রেণির গড় দক্ষতা (%)",
      avgBase != null ? avgBase : "—",
      avgMid != null ? avgMid : "—",
      avgEnd != null ? avgEnd : "—",
      classDelta != null
        ? classDelta > 0
          ? `+${classDelta}`
          : classDelta
        : "—",
    ],
    ["উন্নতি করেছে (Δ > ০%)", improvedCount, "", "", ""],
    ["অপরিবর্তিত / অবনতি (Δ ≤ ০%)", stalledOrDeclinedCount, "", "", ""],
    [],
    [
      "দক্ষতাভিত্তিক অগ্রগতি",
      "বেসলাইন গড় (%)",
      "এন্ডলাইন গড় (%)",
      "অগ্রগতি (Δ%)",
      "",
    ],
    ...skills.map((sk, idx) => {
      const agg = skillPhaseAgg[idx]!;
      const bAvg =
        agg.baseCount > 0
          ? Number((agg.baseSum / agg.baseCount).toFixed(1))
          : null;
      const eAvg =
        agg.endCount > 0
          ? Number((agg.endSum / agg.endCount).toFixed(1))
          : null;
      const d =
        bAvg != null && eAvg != null ? Number((eAvg - bAvg).toFixed(1)) : null;
      return [
        `${sk.label} (${toBn(sk.maxScore)})`,
        bAvg != null ? bAvg : "—",
        eAvg != null ? eAvg : "—",
        d != null ? (d > 0 ? `+${d}` : d) : "—",
        "",
      ];
    }),
  ];

  const fileName = `fln-growth-class-${classConfig.id}-${subject}.xlsx`;
  return { titleRow, metaRow, headers, rows, summaryRows, fileName };
}

/**
 * Dynamically loads SheetJS (`xlsx`) and downloads the 2-sheet FLN Growth/Delta `.xlsx`.
 */
export async function exportFlnGrowthXlsx(
  params: FlnGrowthExportParams,
): Promise<string> {
  const XLSX = await import("xlsx");
  const data = buildFlnGrowthSheetData(params);

  const mainAoa: (string | number)[][] = [
    [...data.titleRow],
    [...data.metaRow],
    [],
    [...data.headers],
    ...data.rows.map((r) => [...r]),
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(mainAoa);
  wsMain["!cols"] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 22 },
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(
    data.summaryRows.map((r) => [...r]),
  );
  wsSummary["!cols"] = [
    { wch: 30 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "FLN অগ্রগতি তুলনা");
  XLSX.utils.book_append_sheet(wb, wsSummary, "অগ্রগতি সারসংক্ষেপ");
  XLSX.writeFile(wb, data.fileName);

  return data.fileName;
}
