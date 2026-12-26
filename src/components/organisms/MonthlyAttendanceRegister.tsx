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
    className: "text-emerald-800 bg-emerald-50/70 font-bold",
  },
  absent: {
    label: "অ",
    className: "text-rose-800 bg-rose-50/80 font-bold",
  },
  leave: {
    label: "ছ",
    className: "text-amber-800 bg-amber-50/80 font-bold",
  },
};

/**
 * Sovereign Paper & Royal Emerald-Gold A4 Landscape Monthly Attendance Register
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
      <div className="no-print rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="মাসিক রেজিস্টার শ্রেণি"
              value={String(selectedClass.id)}
              onChange={(e) => onClassChange(Number(e.target.value))}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 min-h-[40px]"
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
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 min-h-[40px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingXlsx || allRows.length === 0}
              onClick={onExportXlsx}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-heading font-semibold transition-all whitespace-nowrap disabled:opacity-50"
            >
              <DownloadIcon size={15} />
              <span>{exportingXlsx ? "তৈরি হচ্ছে…" : "Excel (.xlsx)"}</span>
            </button>

            <button
              type="button"
              disabled={visibleRows.length === 0}
              onClick={handlePrint}
              aria-label="মাসিক হাজিরা প্রিন্ট করুন"
              className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-heading font-semibold whitespace-nowrap disabled:opacity-50"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন (A4)</span>
            </button>
          </div>
        </div>

        {/* Stipend Eligibility Filter Chips */}
        <div
          className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800"
          role="group"
          aria-label="উপবৃত্তি যোগ্যতা ফিল্টার"
        >
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            উপবৃত্তি ফিল্টার (ন্যূনতম {toBn(STIPEND_MIN_ATTENDANCE_PERCENT)}%):
          </span>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              filter === "all"
                ? "bg-emerald-900 text-white"
                : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            সব শিক্ষার্থী ({toBn(allRows.length)})
          </button>
          <button
            type="button"
            onClick={() => setFilter("eligible")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              filter === "eligible"
                ? "bg-emerald-700 text-white"
                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
            }`}
          >
            উপবৃত্তি যোগ্য ≥৮০% ({toBn(eligibleCount)})
          </button>
          <button
            type="button"
            onClick={() => setFilter("at-risk")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
              filter === "at-risk"
                ? "bg-rose-700 text-white"
                : "bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800 hover:bg-rose-100"
            }`}
          >
            উপবৃত্তি ঝুঁকি &lt;৮০% ({toBn(atRiskCount)})
          </button>
        </div>
      </div>

      {/* Printable Sovereign Paper A4 Landscape Register */}
      <section
        aria-label="মাসিক হাজিরা খাতা ও উপবৃত্তি রিপোর্ট"
        className="landscape-register-sheet rounded-2xl border border-emerald-900/20 bg-white text-slate-900 shadow-sm overflow-hidden print:rounded-none print:border-0 print:shadow-none"
      >
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 print:h-1"
        />

        <div className="p-4 sm:p-5 print:p-2 space-y-3.5 print:space-y-2">
          {/* Official Header */}
          <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-2.5 border-b-2 border-emerald-900/20 print:pb-1.5">
            <div className="flex items-center gap-3 min-w-0">
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt="বিদ্যালয়ের লোগো"
                  className="w-11 h-11 rounded-xl object-contain border border-emerald-900/15 bg-white p-1 shrink-0 print:w-9 print:h-9"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl border border-emerald-900/15 bg-emerald-50/60 flex items-center justify-center shrink-0 print:w-9 print:h-9">
                  <AppLogoMark size={30} />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wide text-emerald-800">
                  মাসিক উপস্থিতি রেজিস্টার ও প্রাথমিক শিক্ষা উপবৃত্তি যাচাই প্রতিবেদন
                </p>
                <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 leading-tight truncate print:text-sm">
                  {school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
                </h2>
                <p className="text-xs text-slate-600">
                  সংকেত: উ = উপস্থিত • অ = অনুপস্থিত • ছ = ছুটি • উপবৃত্তির শর্ত: ন্যূনতম{" "}
                  {toBn(STIPEND_MIN_ATTENDANCE_PERCENT)}% উপস্থিতি
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end shrink-0">
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-900 text-white text-xs font-heading font-bold">
                শ্রেণি: {selectedClass.name}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold">
                মাস: {monthLabel}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold tabular-nums">
                কার্যদিবস: {toBn(recordedDaysCount)} দিন
              </span>
            </div>
          </header>

          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 print:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5">
              <p className="text-xs font-semibold text-slate-600">
                মোট শিক্ষার্থী
              </p>
              <p className="text-base font-heading font-extrabold text-slate-900 tabular-nums">
                {toBn(allRows.length)} জন
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5">
              <p className="text-xs font-semibold text-emerald-800">
                মাসিক গড় উপস্থিতি
              </p>
              <p className="text-base font-heading font-extrabold text-emerald-900 tabular-nums">
                {toBn(avgPct)}%
              </p>
            </div>
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5">
              <p className="text-xs font-semibold text-emerald-800">
                উপবৃত্তি যোগ্য (≥৮০%)
              </p>
              <p className="text-base font-heading font-extrabold text-emerald-900 tabular-nums">
                {toBn(eligibleCount)} জন
              </p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5">
              <p className="text-xs font-semibold text-rose-800">
                উপবৃত্তি ঝুঁকি (&lt;৮০%)
              </p>
              <p className="text-base font-heading font-extrabold text-rose-900 tabular-nums">
                {toBn(atRiskCount)} জন
              </p>
            </div>
          </div>

          {/* Student × Day Matrix */}
          <div className="overflow-x-auto rounded-xl border border-slate-300 print:overflow-visible">
            <table className="w-full border-collapse text-xs text-slate-900 tabular-nums">
              <thead>
                <tr className="bg-emerald-900 text-white font-heading">
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center w-9">
                    রোল
                  </th>
                  <th className="border border-emerald-800 px-2 py-1.5 text-left sm:min-w-[120px]">
                    শিক্ষার্থীর নাম
                  </th>
                  {dayNumbers.map((d) => (
                    <th
                      key={d}
                      className="border border-emerald-800 px-0.5 py-1.5 text-center w-5 text-xs"
                    >
                      {toBn(d)}
                    </th>
                  ))}
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center bg-emerald-950/60">
                    উঃ
                  </th>
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center bg-emerald-950/60">
                    অঃ
                  </th>
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center bg-emerald-950/60">
                    ছুঃ
                  </th>
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center">
                    হার %
                  </th>
                  <th className="border border-emerald-800 px-1.5 py-1.5 text-center">
                    উপবৃত্তি
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={daysCount + 7}
                      className="border border-slate-300 px-4 py-6 text-center text-slate-600 font-semibold"
                    >
                      এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => (
                    <tr
                      key={row.student.id}
                      className={
                        row.stipendStatus === "at-risk"
                          ? "bg-rose-50/40"
                          : idx % 2 === 0
                            ? "bg-white"
                            : "bg-slate-50/70"
                      }
                    >
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold">
                        {toBn(row.student.roll)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold whitespace-nowrap">
                        {row.student.name}
                      </td>
                      {row.days.map((st, dIdx) => {
                        const meta = st ? STATUS_BADGE_MAP[st] : null;
                        return (
                          <td
                            key={`${row.student.id}-d-${dIdx}`}
                            className={`border border-slate-300 px-0.5 py-1 text-center text-xs ${
                              meta ? meta.className : "text-slate-300"
                            }`}
                          >
                            {meta ? meta.label : "·"}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold text-emerald-900">
                        {toBn(row.present)}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold text-rose-800">
                        {toBn(row.absent)}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold text-amber-800">
                        {toBn(row.leave)}
                      </td>
                      <td
                        className={`border border-slate-300 px-1.5 py-1 text-center font-extrabold ${
                          row.stipendStatus === "at-risk"
                            ? "text-rose-800"
                            : "text-slate-900"
                        }`}
                      >
                        {row.pct != null ? `${toBn(row.pct)}%` : "—"}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center whitespace-nowrap">
                        {row.stipendStatus === "eligible" ? (
                          <span className="inline-block px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-xs">
                            যোগ্য
                          </span>
                        ) : row.stipendStatus === "at-risk" ? (
                          <span className="inline-block px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-900 font-bold text-xs">
                            ঝুঁকি
                          </span>
                        ) : (
                          <span className="text-slate-500 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Official Signature Footer */}
          <div className="landscape-register-footer grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5 print:grid-cols-3 print:pt-4 text-xs text-slate-800 font-bold">
            <div className="self-end text-center">
              <div className="border-t-2 border-slate-500 pt-1">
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
              <div className="border-t-2 border-slate-500 pt-1">
                প্রধান শিক্ষকের স্বাক্ষর ও সীল
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                {school?.headTeacherName || "________________"}
              </p>
            </div>

            <div className="self-end text-center">
              <div className="border-t-2 border-slate-500 pt-1">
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
