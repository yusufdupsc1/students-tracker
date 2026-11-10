import { sanitizeSpreadsheetCell } from "./tabulationExport";
import type { ClassConfig, School, Student } from "../types";

export interface RosterExportParams {
  readonly school?: School | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
}

export interface RosterSheetData {
  readonly titleRow: readonly (string | number)[];
  readonly metaRow: readonly (string | number)[];
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly summaryRows: readonly (readonly (string | number)[])[];
  readonly fileName: string;
}

function genderLabel(gender: Student["gender"]): string {
  if (gender === "male") return "ছাত্র";
  if (gender === "female") return "ছাত্রী";
  if (gender === "other") return "অন্যান্য";
  return "—";
}

function resolveGuardianPhone(student: Student): string | number {
  const raw = (student.guardianPhone || student.phone || "").trim();
  return raw ? sanitizeSpreadsheetCell(raw) : "—";
}

function resolveAddress(student: Student): string | number {
  const parts = [student.village?.trim(), student.address?.trim()].filter(
    Boolean,
  );
  if (parts.length === 0) return "—";
  // Avoid repeating identical village and address strings
  const unique = Array.from(new Set(parts));
  return sanitizeSpreadsheetCell(unique.join(", "));
}

/**
 * Builds official DPE/NCTB Class Student Roster & Guardian Directory rows for `.xlsx`.
 */
export function buildRosterSheetData({
  school,
  classConfig,
  students,
}: RosterExportParams): RosterSheetData {
  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const year = school?.academicYear || String(new Date().getFullYear());

  const classStudents = [...students]
    .filter((s) => s.classId === classConfig.id)
    .sort((a, b) => (a.roll || 0) - (b.roll || 0));

  const headers = [
    "রোল",
    "শিক্ষার্থীর নাম",
    "লিঙ্গ",
    "শাখা",
    "অভিভাবকের নাম",
    "অভিভাবকের মোবাইল",
    "জন্ম তারিখ",
    "ধর্ম",
    "রক্তের গ্রুপ",
    "গ্রাম / ঠিকানা",
    "বিশেষ চাহিদা",
    "উপস্থিতি (%)",
  ];

  let maleCount = 0;
  let femaleCount = 0;
  let otherOrUnsetCount = 0;
  let specialNeedsCount = 0;
  let withPhoneCount = 0;

  const rows: (string | number)[][] = classStudents.map((s) => {
    if (s.gender === "male") maleCount += 1;
    else if (s.gender === "female") femaleCount += 1;
    else otherOrUnsetCount += 1;

    if (s.specialNeeds) specialNeedsCount += 1;
    const phone = resolveGuardianPhone(s);
    if (phone !== "—") withPhoneCount += 1;

    return [
      s.roll,
      sanitizeSpreadsheetCell(s.name),
      genderLabel(s.gender),
      s.section?.trim() ? sanitizeSpreadsheetCell(s.section.trim()) : "—",
      s.guardian?.trim() ? sanitizeSpreadsheetCell(s.guardian.trim()) : "—",
      phone,
      s.dob?.trim() ? sanitizeSpreadsheetCell(s.dob.trim()) : "—",
      s.religion?.trim() ? sanitizeSpreadsheetCell(s.religion.trim()) : "—",
      s.bloodGroup?.trim() ? sanitizeSpreadsheetCell(s.bloodGroup.trim()) : "—",
      resolveAddress(s),
      s.specialNeeds ? "হ্যাঁ (৩৩% পাস)" : "না",
      typeof s.attendance === "number" && Number.isFinite(s.attendance)
        ? s.attendance
        : "—",
    ];
  });

  const titleRow = [
    sanitizeSpreadsheetCell(
      `${schoolName} — শিক্ষার্থী তালিকা ও অভিভাবক ডিরেক্টরি (${classConfig.name} • শিক্ষাবর্ষ ${year})`,
    ),
  ];

  const metaParts = [
    school?.upazila ? `উপজেলা: ${school.upazila}` : null,
    school?.district ? `জেলা: ${school.district}` : null,
    school?.eiin ? `EIIN: ${school.eiin}` : null,
  ].filter(Boolean);
  const metaRow = [
    sanitizeSpreadsheetCell(
      metaParts.length > 0
        ? metaParts.join(" | ")
        : "প্রাথমিক শিক্ষা অধিদপ্তর (DPE) / NCTB ২০২৬ শ্রেণি রোস্টার",
    ),
  ];

  const summaryRows: (string | number)[][] = [
    ["বিবরণ", "মান"],
    ["বিদ্যালয়ের নাম", sanitizeSpreadsheetCell(schoolName)],
    ["শিক্ষাবর্ষ", sanitizeSpreadsheetCell(year)],
    ["শ্রেণি", classConfig.name],
    ["মোট শিক্ষার্থী", classStudents.length],
    ["ছাত্র", maleCount],
    ["ছাত্রী", femaleCount],
    ["অন্যান্য / অনির্দিষ্ট", otherOrUnsetCount],
    ["বিশেষ চাহিদাসম্পন্ন (৩৩% পাস)", specialNeedsCount],
    ["অভিভাবকের মোবাইল সংরক্ষিত", withPhoneCount],
    ["মোবাইল নম্বর অনুপস্থিত", classStudents.length - withPhoneCount],
  ];

  const fileName = `roster-class-${classConfig.id}.xlsx`;
  return { titleRow, metaRow, headers, rows, summaryRows, fileName };
}

/**
 * Dynamically loads SheetJS (`xlsx`) and downloads the 2-sheet Class Roster `.xlsx`.
 */
export async function exportClassRosterXlsx(
  params: RosterExportParams,
): Promise<string> {
  const XLSX = await import("xlsx");
  const data = buildRosterSheetData(params);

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
    { wch: 10 },
    { wch: 8 },
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 26 },
    { wch: 16 },
    { wch: 14 },
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(
    data.summaryRows.map((r) => [...r]),
  );
  wsSummary["!cols"] = [{ wch: 30 }, { wch: 24 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "শিক্ষার্থী তালিকা");
  XLSX.utils.book_append_sheet(wb, wsSummary, "তালিকা সারসংক্ষেপ");
  XLSX.writeFile(wb, data.fileName);

  return data.fileName;
}
