import { useMemo, useState } from "react";
import {
  formatMonthLabelBn,
  getDaysInMonth,
} from "../../lib/monthlyAttendanceExport";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassConfig,
  School,
  Student,
} from "../../types";
import { DownloadIcon, PrinterIcon } from "../atoms";
import { AppLogoMark } from "../atoms/AppLogoMark";

/**
 * Primary Education Stipend (উপবৃত্তি) minimum monthly attendance eligibility threshold.
 */
export const STIPEND_MIN_ATTENDANCE_PERCENT = 80;

type StipendFilter = "all" | "eligible" | "at-risk";

export interface MonthlyAttendanceRegisterProps {
  readonly school: School | undefined;
  readonly classes: readonly ClassConfig[];
  readonly selectedClass: ClassConfig | undefined;
  readonly onClassChange: (classId: number) => void;
  readonly yearMonth: string;
  readonly onYearMonthChange: (yearMonth: string) => void;
  readonly students: readonly Student[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly exportingXlsx: boolean;
  readonly onExportXlsx: () => void;
}

interface MonthlyStudentRow {
  readonly student: Student;
  readonly days: readonly (AttendanceStatus | undefined)[];
  readonly present: number;
  readonly absent: number;
  readonly leave: number;
  readonly workingDays: number;
  readonly pct: number | null;
  readonly stipendStatus: "eligible" | "at-risk" | "no-data";
}

const STATUS_BADGE_MAP: Record<
  AttendanceStatus,
  { label: string; className: string }
> = {
  present: {
    label: "উ",
    className: "text-bd-green-900 bg-emerald-50/70 font-bold",
  },
  absent: {
    label: "অ",
    className: "text-rose-800 bg-rose-50/80 font-bold",
  },
  leave: {
    label: "ছ",
    className: "text-amber-900 bg-amber-50/80 font-bold",
  },
};

/**
 * Sovereign Paper & Low-Ink Archival A4 Landscape Monthly Attendance Register
 * with 80% Primary Education Stipend (উপবৃত্তি) eligibility flags and instant print.
 */
export function MonthlyAttendanceRegister({
  school,
  classes,
  selectedClass,
  onClassChange,
  yearMonth,
  onYearMonthChange,
  students,
  attendanceRecords,
  exportingXlsx,
  onExportXlsx,
}: MonthlyAttendanceRegisterProps) {
  const [filter, setFilter] = useState<StipendFilter>("all");

  const daysCount = useMemo(() => getDaysInMonth(yearMonth), [yearMonth]);
  const dayNumbers = useMemo(
    () => Array.from({ length: daysCount }, (_, i) => i + 1),
    [daysCount],
  );
  const monthLabel = useMemo(() => formatMonthLabelBn(yearMonth), [yearMonth]);

  const { allRows, avgPct, eligibleCount, atRiskCount, recordedDaysCount } =
    useMemo(() => {
      if (!selectedClass) {
        return {
          allRows: [] as MonthlyStudentRow[],
          avgPct: 0,
          eligibleCount: 0,
          atRiskCount: 0,
          recordedDaysCount: 0,
        };
      }

      const classStudents = [...students]
        .filter((s) => s.classId === selectedClass.id)
        .sort((a, b) => a.roll - b.roll);

      const monthPrefix = `${yearMonth}-`;
      const byStudentDay = new Map<string, Map<number, AttendanceStatus>>();
      const recordedDates = new Set<string>();

      for (const r of attendanceRecords) {
        if (r.classId !== selectedClass.id || !r.date.startsWith(monthPrefix)) {
          continue;
        }
        const dayNum = Number(r.date.slice(8, 10));
        if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > daysCount) {
          continue;
        }
        recordedDates.add(r.date);
        let map = byStudentDay.get(r.studentId);
        if (!map) {
          map = new Map();
          byStudentDay.set(r.studentId, map);
        }
        map.set(dayNum, r.status);
      }

      let totalPresent = 0;
      let totalWorking = 0;
      let eligible = 0;
      let atRisk = 0;

      const built: MonthlyStudentRow[] = classStudents.map((student) => {
        const dayMap = byStudentDay.get(student.id);
        const days: (AttendanceStatus | undefined)[] = [];
        let present = 0;
        let absent = 0;
        let leave = 0;
        let workingDays = 0;

        for (let d = 1; d <= daysCount; d += 1) {
          const st = dayMap?.get(d);
          days.push(st);
          if (st) {
            workingDays += 1;
            if (st === "present") present += 1;
            else if (st === "absent") absent += 1;
            else if (st === "leave") leave += 1;
          }
        }

        totalPresent += present;
        totalWorking += workingDays;

        const pct =
          workingDays > 0 ? Math.round((present / workingDays) * 100) : null;

        let stipendStatus: "eligible" | "at-risk" | "no-data" = "no-data";
        if (pct != null) {
          if (pct >= STIPEND_MIN_ATTENDANCE_PERCENT) {
            stipendStatus = "eligible";
            eligible += 1;
          } else {
            stipendStatus = "at-risk";
            atRisk += 1;
          }
        }

        return {
          student,
          days,
          present,
          absent,
          leave,
          workingDays,
          pct,
          stipendStatus,
        };
      });

      const overall =
        totalWorking > 0 ? Math.round((totalPresent / totalWorking) * 100) : 0;

      return {
        allRows: built,
        avgPct: overall,
        eligibleCount: eligible,
        atRiskCount: atRisk,
        recordedDaysCount: recordedDates.size,
      };
    }, [attendanceRecords, daysCount, selectedClass, students, yearMonth]);

  const visibleRows = useMemo(() => {
    if (filter === "eligible") {
      return allRows.filter((r) => r.stipendStatus === "eligible");
    }
    if (filter === "at-risk") {
      return allRows.filter((r) => r.stipendStatus === "at-risk");
    }
    return allRows;
  }, [allRows, filter]);

  const visibleTotals = useMemo(() => {
    let sumPresent = 0;
    let sumAbsent = 0;
    let sumLeave = 0;
    let sumWorking = 0;
    let sumEligible = 0;
    for (const r of visibleRows) {
      sumPresent += r.present;
      sumAbsent += r.absent;
      sumLeave += r.leave;
      sumWorking += r.workingDays;
      if (r.stipendStatus === "eligible") sumEligible += 1;
    }
    const overallPct =
      sumWorking > 0 ? Math.round((sumPresent / sumWorking) * 100) : null;
    return {
      sumPresent,
      sumAbsent,
      sumLeave,
      overallPct,
      sumEligible,
    };
  }, [visibleRows]);

  const safeLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const safeSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(school?.schoolSealUrl);

  const handlePrint = () => {
    window.print();
  };

  if (!selectedClass) {
    return null;
  }

  return (
    <div className="space-y-4 print:space-y-0">
      {/* On-Screen Controls Toolbar (hidden in print) */}
      <div className="no-print rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="মাসিক রেজিস্টার শ্রেণি"
              value={String(selectedClass.id)}
              onChange={(e) => onClassChange(Number(e.target.value))}
              className="w-full sm:w-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 min-h-[42px]"
            >
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>

            <input
              type="month"
              aria-label="মাসিক রেজিস্টার মাস"
              value={yearMonth}
              onChange={(e) => onYearMonthChange(e.target.value)}
              className="w-full sm:w-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 min-h-[42px]"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              disabled={exportingXlsx || allRows.length === 0}
              onClick={onExportXlsx}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[42px] rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-heading font-semibold transition-all whitespace-nowrap touch-manipulation active:scale-95 disabled:opacity-50"
            >
              <DownloadIcon size={15} />
              <span>{exportingXlsx ? "তৈরি হচ্ছে…" : "Excel (.xlsx)"}</span>
            </button>

            <button
              type="button"
              disabled={visibleRows.length === 0}
              onClick={handlePrint}
              aria-label="মাসিক হাজিরা প্রিন্ট করুন"
              className="btn-primary inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-heading font-semibold whitespace-nowrap touch-manipulation active:scale-95 disabled:opacity-50"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন (A4)</span>
            </button>
          </div>
        </div>

        {/* Stipend Eligibility Filter Chips */}
        <div
          className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800"
          role="group"
          aria-label="উপবৃত্তি যোগ্যতা ফিল্টার"
        >
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 w-full sm:w-auto">
            উপবৃত্তি ফিল্টার (ন্যূনতম {toBn(STIPEND_MIN_ATTENDANCE_PERCENT)}%):
          </span>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 min-h-[34px] rounded-full text-xs font-bold transition-all touch-manipulation active:scale-95 ${
              filter === "all"
                ? "bg-bd-green-800 text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            সব শিক্ষার্থী ({toBn(allRows.length)})
          </button>
          <button
            type="button"
            onClick={() => setFilter("eligible")}
            className={`px-3 py-1.5 min-h-[34px] rounded-full text-xs font-bold transition-all touch-manipulation active:scale-95 ${
              filter === "eligible"
                ? "bg-emerald-700 text-white shadow-xs"
                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
            }`}
          >
            উপবৃত্তি যোগ্য ≥৮০% ({toBn(eligibleCount)})
          </button>
          <button
            type="button"
            onClick={() => setFilter("at-risk")}
            className={`px-3 py-1.5 min-h-[34px] rounded-full text-xs font-bold transition-all touch-manipulation active:scale-95 ${
              filter === "at-risk"
                ? "bg-rose-700 text-white shadow-xs"
                : "bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800 hover:bg-rose-100"
            }`}
          >
            উপবৃত্তি ঝুঁকি &lt;৮০% ({toBn(atRiskCount)})
          </button>
        </div>
      </div>

      {/* Printable Sovereign Paper A4 Landscape Register (Dark-Mode Proof) */}
      <section
        aria-label="মাসিক হাজিরা খাতা ও উপবৃত্তি রিপোর্ট"
        className="doc-cert-sheet landscape-register-sheet rounded-2xl border-2 border-bd-green-800 bg-white text-slate-900 shadow-sm overflow-hidden print:rounded-none print:border-0 print:shadow-none print:overflow-visible"
      >
        {/* Top Archival Accent Bar */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800 print:h-1"
        />

        <div className="p-3.5 sm:p-5 lg:p-6 print:p-1.5 space-y-3.5 print:space-y-2">
          {/* Official DPE Header */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between print:flex-row print:items-center print:justify-between gap-3.5 pb-3.5 border-b-2 border-bd-green-800/25 print:pb-2">
            <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt="বিদ্যালয়ের লোগো"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain border border-emerald-200 bg-white p-1 shadow-xs shrink-0 print:w-10 print:h-10"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white shadow-xs flex items-center justify-center shrink-0 print:w-10 print:h-10">
                  <AppLogoMark size={38} />
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-xs font-bold tracking-wide text-bd-green-800 leading-snug">
                  গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                </p>
                <h2 className="text-lg sm:text-xl lg:text-2xl font-heading font-extrabold text-slate-900 tracking-tight leading-snug print:text-base">
                  {school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
                </h2>
                <p className="text-xs sm:text-sm font-semibold text-amber-900 leading-snug">
                  মাসিক উপস্থিতি রেজিস্টার ও প্রাথমিক শিক্ষা উপবৃত্তি যাচাই প্রতিবেদন
                </p>
                <p className="text-xs text-slate-600 font-medium leading-snug tabular-nums">
                  সংকেত: উ = উপস্থিত • অ = অনুপস্থিত • ছ = ছুটি • উপবৃত্তির শর্ত: ন্যূনতম{" "}
                  {toBn(STIPEND_MIN_ATTENDANCE_PERCENT)}% উপস্থিতি
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 xl:justify-end print:justify-end shrink-0 pt-0.5 xl:pt-0">
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300/90 text-bd-green-950 text-xs font-heading font-bold whitespace-nowrap shadow-xs">
                শ্রেণি: {selectedClass.name}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300/90 text-amber-950 text-xs font-bold whitespace-nowrap shadow-xs">
                মাস: {monthLabel}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300/90 text-slate-800 text-xs font-bold tabular-nums whitespace-nowrap shadow-xs">
                কার্যদিবস: {toBn(recordedDaysCount)} দিন
              </span>
            </div>
          </div>

          {/* 4-Card Archival KPI Strip (Low-Ink & Dark-Mode Safe) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 print:grid-cols-4 print:gap-2">
            <div className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 print:py-1">
              <p className="text-xs font-semibold text-slate-600">
                মোট শিক্ষার্থী
              </p>
              <p className="text-base sm:text-lg font-heading font-extrabold text-slate-900 tabular-nums print:text-sm">
                {toBn(allRows.length)} জন
              </p>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 print:py-1">
              <p className="text-xs font-semibold text-bd-green-800">
                মাসিক গড় উপস্থিতি
              </p>
              <p className="text-base sm:text-lg font-heading font-extrabold text-bd-green-950 tabular-nums print:text-sm">
                {toBn(avgPct)}%
              </p>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 print:py-1">
              <p className="text-xs font-semibold text-bd-green-800">
                উপবৃত্তি যোগ্য (≥৮০%)
              </p>
              <p className="text-base sm:text-lg font-heading font-extrabold text-bd-green-950 tabular-nums print:text-sm">
                {toBn(eligibleCount)} জন
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 print:py-1">
              <p className="text-xs font-semibold text-rose-800">
                উপবৃত্তি ঝুঁকি (&lt;৮০%)
              </p>
              <p className="text-base sm:text-lg font-heading font-extrabold text-rose-900 tabular-nums print:text-sm">
                {toBn(atRiskCount)} জন
              </p>
            </div>
          </div>

          {/* Mobile Horizontal Scroll Hint */}
          <div className="no-print flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 lg:hidden">
            <span>
              ← বামে-ডানে সোয়াইপ করে ১–{toBn(daysCount)} তারিখ ও উপবৃত্তি দেখুন →
            </span>
          </div>

          {/* Student × Day Matrix (Low-Ink Archival Table + Sticky Mobile Columns) */}
          <div className="w-full overflow-x-auto rounded-xl border border-slate-300 print:rounded-none print:border-slate-400 print:overflow-visible">
            <table className="w-full border-collapse text-xs text-slate-900 tabular-nums">
              <thead>
                <tr className="bg-emerald-50 text-bd-green-950 font-heading border-b-2 border-bd-green-800">
                  <th className="sticky left-0 z-10 bg-emerald-50 print:static border border-slate-300 px-1.5 py-2 text-center w-9 font-extrabold">
                    রোল
                  </th>
                  <th className="sticky left-9 z-10 bg-emerald-50 print:static border border-slate-300 px-2 py-2 text-left sm:min-w-[128px] font-extrabold">
                    শিক্ষার্থীর নাম
                  </th>
                  {dayNumbers.map((d) => (
                    <th
                      key={d}
                      className="border border-slate-300 px-1 py-2 text-center w-6 font-bold"
                    >
                      {toBn(d)}
                    </th>
                  ))}
                  <th className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-amber-950 font-extrabold">
                    উঃ
                  </th>
                  <th className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-amber-950 font-extrabold">
                    অঃ
                  </th>
                  <th className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-amber-950 font-extrabold">
                    ছুঃ
                  </th>
                  <th className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-amber-950 font-extrabold">
                    হার %
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-center bg-amber-50 text-amber-950 font-extrabold">
                    উপবৃত্তি
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={daysCount + 7}
                      className="border border-slate-300 px-4 py-6 text-center text-slate-600 font-semibold bg-white"
                    >
                      এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => {
                    const rowBg =
                      row.stipendStatus === "at-risk"
                        ? "bg-rose-50/40"
                        : idx % 2 === 0
                          ? "bg-white"
                          : "bg-slate-50/70";
                    const stickyBg =
                      row.stipendStatus === "at-risk"
                        ? "bg-rose-50"
                        : idx % 2 === 0
                          ? "bg-white"
                          : "bg-slate-50";
                    return (
                      <tr key={row.student.id} className={rowBg}>
                        <td
                          className={`sticky left-0 z-10 print:static ${stickyBg} border border-slate-300 px-1.5 py-1.5 text-center font-bold text-slate-900`}
                        >
                          {toBn(row.student.roll)}
                        </td>
                        <td
                          className={`sticky left-9 z-10 print:static ${stickyBg} border border-slate-300 px-2 py-1.5 font-semibold whitespace-nowrap text-slate-900`}
                        >
                          {row.student.name}
                        </td>
                        {row.days.map((st, dIdx) => {
                          const meta = st ? STATUS_BADGE_MAP[st] : null;
                          return (
                            <td
                              key={`${row.student.id}-d-${dIdx}`}
                              className={`border border-slate-300 px-0.5 py-1.5 text-center text-xs ${
                                meta ? meta.className : "text-slate-400"
                              }`}
                            >
                              {meta ? meta.label : "·"}
                            </td>
                          );
                        })}
                        <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-bd-green-900">
                          {toBn(row.present)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-rose-800">
                          {toBn(row.absent)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold text-amber-900">
                          {toBn(row.leave)}
                        </td>
                        <td
                          className={`border border-slate-300 px-1.5 py-1.5 text-center font-extrabold ${
                            row.stipendStatus === "at-risk"
                              ? "text-rose-800"
                              : "text-slate-900"
                          }`}
                        >
                          {row.pct != null ? `${toBn(row.pct)}%` : "—"}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-center whitespace-nowrap">
                          {row.stipendStatus === "eligible" ? (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-300 text-bd-green-950 font-bold text-xs">
                              যোগ্য
                            </span>
                          ) : row.stipendStatus === "at-risk" ? (
                            <span className="inline-block px-2 py-0.5 rounded-full bg-rose-100 border border-rose-200 text-rose-900 font-bold text-xs">
                              ঝুঁকি
                            </span>
                          ) : (
                            <span className="text-slate-500 text-xs">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {visibleRows.length > 0 && (
                <tfoot>
                  <tr className="bg-emerald-50 text-bd-green-950 font-heading font-extrabold border-t-2 border-bd-green-800">
                    <td
                      colSpan={2}
                      className="sticky left-0 z-10 bg-emerald-50 print:static border border-slate-300 px-2 py-2 text-left"
                    >
                      সর্বমোট ({toBn(visibleRows.length)} জন)
                    </td>
                    <td
                      colSpan={daysCount}
                      className="border border-slate-300 px-2 py-2 text-right text-xs font-semibold text-slate-700"
                    >
                      মোট কার্যদিবস: {toBn(recordedDaysCount)} দিন
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-bd-green-950">
                      {toBn(visibleTotals.sumPresent)}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-rose-900">
                      {toBn(visibleTotals.sumAbsent)}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-amber-950">
                      {toBn(visibleTotals.sumLeave)}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-slate-900">
                      {visibleTotals.overallPct != null
                        ? `${toBn(visibleTotals.overallPct)}%`
                        : "—"}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-2 text-center bg-amber-50 text-bd-green-950 whitespace-nowrap">
                      যোগ্য: {toBn(visibleTotals.sumEligible)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Official Signature Footer */}
          <div className="landscape-register-footer grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-6 print:grid-cols-3 print:pt-4 text-xs text-slate-800 font-bold">
            <div className="self-end text-center">
              <div className="border-t border-slate-500 pt-1.5">
                শ্রেণি শিক্ষকের স্বাক্ষর
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                তারিখ: ________________
              </p>
            </div>

            <div className="self-end text-center">
              {(safeSig || safeSeal) && (
                <div className="mb-1 flex items-end justify-center gap-2">
                  {safeSeal && (
                    <img
                      src={safeSeal}
                      alt="বিদ্যালয়ের সীল"
                      className="h-9 w-9 object-contain"
                    />
                  )}
                  {safeSig && (
                    <img
                      src={safeSig}
                      alt="প্রধান শিক্ষকের স্বাক্ষর"
                      className="h-8 max-w-[110px] object-contain"
                    />
                  )}
                </div>
              )}
              <div className="border-t border-slate-500 pt-1.5">
                প্রধান শিক্ষকের স্বাক্ষর ও সীল
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                {school?.headTeacherName || "________________"}
              </p>
            </div>

            <div className="self-end text-center">
              <div className="border-t border-slate-500 pt-1.5">
                উপজেলা শিক্ষা অফিস / ATEO
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                উপবৃত্তি যাচাই ও স্বাক্ষর
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
