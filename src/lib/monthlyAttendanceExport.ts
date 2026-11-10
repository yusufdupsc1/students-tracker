import { NCTB_2026_ATTENDANCE_MIN_PERCENT } from "./assessmentSplit";
import { toBn } from "./numerals";
import { sanitizeSpreadsheetCell } from "./tabulationExport";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassConfig,
  School,
  Student,
} from "../types";

const STATUS_CODE: Record<AttendanceStatus, string> = {
  present: "উ",
  absent: "অ",
  leave: "ছ",
};

const BN_MONTHS: readonly string[] = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];

/**
 * Returns the exact number of calendar days for a `YYYY-MM` string.
 */
export function getDaysInMonth(yearMonth: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return 31;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return 31;
  return new Date(year, month, 0).getDate();
}

export function formatMonthLabelBn(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = match[1]!;
  const monthIdx = Number(match[2]) - 1;
  const monthName = BN_MONTHS[monthIdx] ?? match[2]!;
  return `${monthName} ${toBn(year)}`;
}

export interface MonthlyAttendanceExportParams {
  readonly school: School | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly yearMonth: string; // YYYY-MM
}

export interface MonthlyAttendanceSheetData {
  readonly titleRow: readonly (string | number)[];
  readonly metaRow: readonly (string | number)[];
  readonly headers: readonly string[];
  readonly rows: readonly (readonly (string | number)[])[];
  readonly summaryRows: readonly (readonly (string | number)[])[];
  readonly fileName: string;
}

/**
 * Builds an official Monthly Attendance Register (Day 1..31) + summary metrics for `.xlsx` export.
 */
export function buildMonthlyAttendanceSheetData({
  school,
  classConfig,
  students,
  attendanceRecords,
  yearMonth,
}: MonthlyAttendanceExportParams): MonthlyAttendanceSheetData {
  const daysCount = getDaysInMonth(yearMonth);
  const monthLabel = formatMonthLabelBn(yearMonth);
  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";

  const classStudents = [...students]
    .filter((s) => s.classId === classConfig.id)
    .sort((a, b) => a.roll - b.roll);

  // Map studentId -> (dayNumber -> status)
  const monthPrefix = `${yearMonth}-`;
  const byStudentDay = new Map<string, Map<number, AttendanceStatus>>();
  const recordedDates = new Set<string>();

  for (const r of attendanceRecords) {
    if (r.classId !== classConfig.id || !r.date.startsWith(monthPrefix)) {
      continue;
    }
    const dayNum = Number(r.date.slice(8, 10));
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > daysCount) {
      continue;
    }
    recordedDates.add(r.date);
    let dayMap = byStudentDay.get(r.studentId);
    if (!dayMap) {
      dayMap = new Map();
      byStudentDay.set(r.studentId, dayMap);
    }
    dayMap.set(dayNum, r.status);
  }

  const dayHeaders: string[] = [];
  for (let d = 1; d <= daysCount; d += 1) {
    dayHeaders.push(toBn(d));
  }

  const headers = [
    "রোল",
    "শিক্ষার্থীর নাম",
    ...dayHeaders,
    "উপস্থিত",
    "অনুপস্থিত",
    "ছুটি",
    "কার্যদিবস",
    "হার (%)",
    "মন্তব্য",
  ];

  let totalPresentAll = 0;
  let totalDaysAll = 0;
  let lowAttendanceCount = 0;

  const rows: (string | number)[][] = classStudents.map((student) => {
    const dayMap = byStudentDay.get(student.id);
    const dayCells: string[] = [];
    let presentDays = 0;
    let absentDays = 0;
    let leaveDays = 0;
    let workingDays = 0;

    for (let d = 1; d <= daysCount; d += 1) {
      const st = dayMap?.get(d);
      if (!st) {
        dayCells.push("—");
      } else {
        dayCells.push(STATUS_CODE[st]);
        workingDays += 1;
        if (st === "present") presentDays += 1;
        else if (st === "absent") absentDays += 1;
        else if (st === "leave") leaveDays += 1;
      }
    }

    totalPresentAll += presentDays;
    totalDaysAll += workingDays;

    const pct =
      workingDays > 0 ? Math.round((presentDays / workingDays) * 100) : null;
    if (pct != null && pct < NCTB_2026_ATTENDANCE_MIN_PERCENT) {
      lowAttendanceCount += 1;
    }

    const note =
      pct == null
        ? "রেকর্ড নেই"
        : pct < NCTB_2026_ATTENDANCE_MIN_PERCENT
          ? "উপস্থিতি < ৮৫%"
          : "স্বাভাবিক";

    return [
      student.roll,
      sanitizeSpreadsheetCell(student.name),
      ...dayCells,
      presentDays,
      absentDays,
      leaveDays,
      workingDays,
      pct != null ? pct : "—",
      note,
    ];
  });

  const overallPct =
    totalDaysAll > 0
      ? Number(((totalPresentAll / totalDaysAll) * 100).toFixed(1))
      : 0;

  const titleRow = [
    sanitizeSpreadsheetCell(
      `${schoolName} — মাসিক হাজিরা রেজিস্টার (${classConfig.name} • ${monthLabel})`,
    ),
  ];
  const metaRow = [
    "সংকেত: উ = উপস্থিত, অ = অনুপস্থিত, ছ = ছুটি | এনসিটিবি ২০২৬ শর্ত: ন্যূনতম ৮৫% উপস্থিতি",
  ];

  const summaryRows: (string | number)[][] = [
    ["বিবরণ", "মান"],
    ["বিদ্যালয়ের নাম", sanitizeSpreadsheetCell(schoolName)],
    ["শ্রেণি", classConfig.name],
    ["মাস", monthLabel],
    ["মোট শিক্ষার্থী", classStudents.length],
    ["নথিভুক্ত কার্যদিবস", recordedDates.size],
    ["মাসিক গড় উপস্থিতি (%)", overallPct],
    ["৮৫%-এর কম উপস্থিতি (জন)", lowAttendanceCount],
  ];

  const safeMonth = yearMonth.replace(/[^0-9-]/g, "");
  const fileName = `attendance-class-${classConfig.id}-${safeMonth}.xlsx`;

  return { titleRow, metaRow, headers, rows, summaryRows, fileName };
}

/**
 * Dynamically loads SheetJS (`xlsx`) and downloads the Monthly Attendance Register `.xlsx`.
 */
export async function exportMonthlyAttendanceXlsx(
  params: MonthlyAttendanceExportParams,
): Promise<string> {
  const XLSX = await import("xlsx");
  const data = buildMonthlyAttendanceSheetData(params);

  const mainAoa: (string | number)[][] = [
    [...data.titleRow],
    [...data.metaRow],
    [],
    [...data.headers],
    ...data.rows.map((r) => [...r]),
  ];

  const wsMain = XLSX.utils.aoa_to_sheet(mainAoa);
  const daysCount = getDaysInMonth(params.yearMonth);
  wsMain["!cols"] = data.headers.map((_, idx) => {
    if (idx === 0) return { wch: 7 };
    if (idx === 1) return { wch: 22 };
    if (idx >= 2 && idx < 2 + daysCount) return { wch: 4 };
    if (idx === data.headers.length - 1) return { wch: 16 };
    return { wch: 10 };
  });

  const wsSummary = XLSX.utils.aoa_to_sheet(
    data.summaryRows.map((r) => [...r]),
  );
  wsSummary["!cols"] = [{ wch: 28 }, { wch: 28 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "মাসিক হাজিরা");
  XLSX.utils.book_append_sheet(wb, wsSummary, "মাসিক সারসংক্ষেপ");
  XLSX.writeFile(wb, data.fileName);

  return data.fileName;
}
