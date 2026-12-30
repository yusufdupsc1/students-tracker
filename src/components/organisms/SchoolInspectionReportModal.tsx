import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useMemo } from "react";
import {
  computeStudentAttendanceRate,
  getTodayIsoDate,
} from "../../lib/attendance";
import { calculateAverage, calculateResult } from "../../lib/calculations";
import { formatBdDate, toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import { CloseIcon, PrinterIcon } from "../atoms";
import { AppLogoMark } from "../atoms/AppLogoMark";
import { STIPEND_MIN_ATTENDANCE_PERCENT } from "./MonthlyAttendanceRegister";

export interface SchoolInspectionReportModalProps {
  readonly isOpen: boolean;
  readonly school: School | undefined;
  readonly classes: readonly ClassConfig[];
  readonly students: readonly Student[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly scale: GradingScaleRow[];
  readonly onClose: () => void;
}

interface ClassRowStats {
  readonly classId: number;
  readonly className: string;
  readonly studentCount: number;
  readonly specialNeedsCount: number;
  readonly avgAttendancePct: number | null;
  readonly stipendEligibleCount: number;
  readonly avgMarkPct: number;
  readonly passRatePct: number;
}

/**
 * 1-Page A4 Portrait Sovereign Paper & Royal Emerald-Gold School Summary
 * & ATEO Inspection One-Pager (বিদ্যালয় সারসংক্ষেপ ও পরিদর্শন প্রতিবেদন).
 */
export function SchoolInspectionReportModal({
  isOpen,
  school,
  classes,
  students,
  attendanceRecords,
  scale,
  onClose,
}: SchoolInspectionReportModalProps) {
  useEscapeKey(onClose, isOpen);
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const summary = useMemo(() => {
    const attByStudent = new Map<string, AttendanceRecord[]>();
    for (const r of attendanceRecords) {
      const list = attByStudent.get(r.studentId);
      if (list) list.push(r);
      else attByStudent.set(r.studentId, [r]);
    }

    const sortedClasses = [...classes].sort((a, b) => a.id - b.id);
    const rows: ClassRowStats[] = [];

    let totalStudents = 0;
    let totalSpecialNeeds = 0;
    let totalStipendEligible = 0;
    let totalAttSum = 0;
    let totalAttCount = 0;
    let totalMarkSum = 0;
    let totalPassCount = 0;

    for (const cls of sortedClasses) {
      const clsStudents = students.filter((s) => s.classId === cls.id);
      const count = clsStudents.length;
      if (count === 0) continue;

      let specialNeeds = 0;
      let stipendEligible = 0;
      let attSum = 0;
      let attCount = 0;
      let markSum = 0;
      let passCount = 0;

      for (const st of clsStudents) {
        if (st.specialNeeds) specialNeeds += 1;
        const attPct = computeStudentAttendanceRate(
          st,
          attByStudent.get(st.id) ?? [],
        ).pct;
        if (attPct != null) {
          attSum += attPct;
          attCount += 1;
          if (attPct >= STIPEND_MIN_ATTENDANCE_PERCENT) {
            stipendEligible += 1;
          }
        }
        markSum += calculateAverage(st, cls);
        if (calculateResult(st, cls, scale) === "Pass") passCount += 1;
      }

      totalStudents += count;
      totalSpecialNeeds += specialNeeds;
      totalStipendEligible += stipendEligible;
      totalAttSum += attSum;
      totalAttCount += attCount;
      totalMarkSum += markSum;
      totalPassCount += passCount;

      rows.push({
        classId: cls.id,
        className: cls.name,
        studentCount: count,
        specialNeedsCount: specialNeeds,
        avgAttendancePct: attCount > 0 ? Math.round(attSum / attCount) : null,
        stipendEligibleCount: stipendEligible,
        avgMarkPct: Math.round(markSum / count),
        passRatePct: Math.round((passCount / count) * 100),
      });
    }

    return {
      rows,
      totalStudents,
      totalSpecialNeeds,
      totalStipendEligible,
      overallAttendancePct:
        totalAttCount > 0 ? Math.round(totalAttSum / totalAttCount) : null,
      overallAvgMarkPct:
        totalStudents > 0 ? Math.round(totalMarkSum / totalStudents) : 0,
      overallPassRatePct:
        totalStudents > 0
          ? Math.round((totalPassCount / totalStudents) * 100)
          : 0,
    };
  }, [attendanceRecords, classes, scale, students]);

  if (!isOpen) return null;

  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const addressLine = [
    school?.village ? `গ্রাম: ${school.village}` : "",
    school?.postOffice ? `পোস্ট: ${school.postOffice}` : "",
    school?.upazila ? `উপজেলা: ${school.upazila}` : "",
    school?.district ? `জেলা: ${school.district}` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  const safeLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const safeSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(school?.schoolSealUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="বিদ্যালয় সারসংক্ষেপ ও ATEO পরিদর্শন প্রতিবেদন"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:static print:inset-auto print:bg-white print:p-0 print:block"
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-emerald-900/20 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none print:overflow-visible">
        {/* Modal Toolbar (hidden in print) */}
        <div className="no-print px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200">
              বিদ্যালয় সারসংক্ষেপ ও পরিদর্শন প্রতিবেদন (A4)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              ATEO / UEO পরিদর্শনের জন্য এক-পাতার শ্রেণিভিত্তিক উপস্থিতি, উপবৃত্তি ও
              ফলাফল সারসংক্ষেপ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 min-h-10 rounded-xl text-xs sm:text-sm font-heading font-semibold whitespace-nowrap"
            >
              <PrinterIcon size={15} />
              <span>প্রিন্ট করুন (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        </div>

        {/* Printable 1-Page Sovereign Paper Sheet */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100/70 dark:bg-slate-950/60 print:bg-white print:p-0 print:overflow-visible">
          <article className="doc-cert-sheet inspection-single-page rounded-2xl border-2 border-emerald-900/25 bg-white text-slate-900 shadow-sm overflow-hidden print:rounded-none print:border print:border-emerald-900/50 print:shadow-none">
            <div
              aria-hidden="true"
              className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 print:h-1"
            />
            <div className="inspection-single-inner p-5 sm:p-6 print:p-4 space-y-4 print:space-y-3">
              {/* Official DPE Header */}
              <header className="flex flex-col sm:flex-row print:flex-row sm:items-center print:items-center sm:justify-between print:justify-between gap-3 print:gap-2 pb-3 print:pb-2 border-b-2 border-emerald-900/20">
                <div className="flex items-center gap-3 min-w-0">
                  {safeLogoUrl ? (
                    <img
                      src={safeLogoUrl}
                      alt="বিদ্যালয়ের লোগো"
                      className="w-12 h-12 rounded-xl object-contain border border-emerald-900/15 p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl border border-emerald-900/15 bg-emerald-50/60 flex items-center justify-center shrink-0">
                      <AppLogoMark size={34} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-emerald-800">
                      গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                    </p>
                    <h3 className="text-lg sm:text-xl font-heading font-extrabold text-slate-900 leading-tight truncate">
                      {schoolName}
                    </h3>
                    {addressLine && (
                      <p className="text-xs text-slate-600 truncate">
                        {addressLine}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-left sm:text-right shrink-0 space-y-1">
                  <span className="inline-block px-2.5 py-1 rounded-lg bg-emerald-900 text-white text-xs font-heading font-bold">
                    বিদ্যালয় পরিদর্শন সারসংক্ষেপ
                  </span>
                  <p className="text-xs text-slate-600 tabular-nums">
                    শিক্ষাবর্ষ:{" "}
                    {toBn(school?.academicYear || new Date().getFullYear())} •
                    তারিখ: {formatBdDate(todayIso)}
                  </p>
                </div>
              </header>

              {/* School-Wide KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 print:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                  <p className="text-xs font-semibold text-slate-600">
                    মোট শিক্ষার্থী
                  </p>
                  <p className="text-lg font-heading font-extrabold text-slate-900 tabular-nums">
                    {toBn(summary.totalStudents)} জন
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <p className="text-xs font-semibold text-emerald-800">
                    গড় উপস্থিতি
                  </p>
                  <p className="text-lg font-heading font-extrabold text-emerald-950 tabular-nums">
                    {summary.overallAttendancePct != null
                      ? `${toBn(summary.overallAttendancePct)}%`
                      : "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                  <p className="text-xs font-semibold text-amber-900">
                    উপবৃত্তি যোগ্য (≥৮০%)
                  </p>
                  <p className="text-lg font-heading font-extrabold text-amber-950 tabular-nums">
                    {toBn(summary.totalStipendEligible)} জন
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <p className="text-xs font-semibold text-emerald-800">
                    সার্বিক পাসের হার
                  </p>
                  <p className="text-lg font-heading font-extrabold text-emerald-950 tabular-nums">
                    {toBn(summary.overallPassRatePct)}%
                  </p>
                </div>
              </div>

              {/* Class-by-Class Summary Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-300 print:overflow-visible">
                <table className="w-full border-collapse text-xs text-slate-900 tabular-nums">
                  <thead>
                    <tr className="bg-emerald-900 text-white font-heading">
                      <th className="border border-emerald-800 px-2.5 py-2 text-left">
                        শ্রেণি
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        শিক্ষার্থী
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        বিশেষ চাহিদা
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        গড় উপস্থিতি
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        উপবৃত্তি যোগ্য
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        গড় নম্বর
                      </th>
                      <th className="border border-emerald-800 px-2 py-2 text-center">
                        পাসের হার
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.rows.map((row, idx) => (
                      <tr
                        key={row.classId}
                        className={
                          idx % 2 === 0 ? "bg-white" : "bg-slate-50/70"
                        }
                      >
                        <td className="border border-slate-300 px-2.5 py-1.5 font-bold">
                          {row.className}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                          {toBn(row.studentCount)} জন
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center">
                          {toBn(row.specialNeedsCount)} জন
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                          {row.avgAttendancePct != null
                            ? `${toBn(row.avgAttendancePct)}%`
                            : "—"}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold text-emerald-900">
                          {toBn(row.stipendEligibleCount)} জন
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                          {toBn(row.avgMarkPct)}%
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-emerald-900">
                          {toBn(row.passRatePct)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-emerald-50 font-extrabold text-emerald-950">
                      <td className="border border-slate-300 px-2.5 py-2">
                        সর্বমোট / বিদ্যালয় গড়
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {toBn(summary.totalStudents)} জন
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {toBn(summary.totalSpecialNeeds)} জন
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {summary.overallAttendancePct != null
                          ? `${toBn(summary.overallAttendancePct)}%`
                          : "—"}
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {toBn(summary.totalStipendEligible)} জন
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {toBn(summary.overallAvgMarkPct)}%
                      </td>
                      <td className="border border-slate-300 px-2 py-2 text-center">
                        {toBn(summary.overallPassRatePct)}%
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* ATEO Inspection Remarks Box */}
              <div className="rounded-xl border border-slate-300 p-3 print:p-2 space-y-3 print:space-y-1.5 print:break-inside-avoid">
                <p className="text-xs font-heading font-bold text-slate-800">
                  পরিদর্শন কর্মকর্তার মন্তব্য ও পরামর্শ (ATEO / UEO):
                </p>
                <div className="border-b border-dashed border-slate-300 h-5 print:h-3.5" />
                <div className="border-b border-dashed border-slate-300 h-5 print:h-3.5" />
                <div className="border-b border-dashed border-slate-300 h-5 print:h-3.5" />
              </div>

              {/* Official Signature Strip */}
              <div className="shrink-0 grid grid-cols-2 gap-8 pt-6 print:pt-2 print:pb-1 text-xs font-bold text-slate-800 print:break-inside-avoid">
                <div className="self-end text-center">
                  {(safeSig || safeSeal) && (
                    <div className="mb-1 flex items-end justify-center gap-2">
                      {safeSeal && (
                        <img
                          src={safeSeal}
                          alt="বিদ্যালয়ের সীল"
                          className="h-10 w-10 object-contain"
                        />
                      )}
                      {safeSig && (
                        <img
                          src={safeSig}
                          alt="প্রধান শিক্ষকের স্বাক্ষর"
                          className="h-8 max-w-[120px] object-contain"
                        />
                      )}
                    </div>
                  )}
                  <div className="border-t-2 border-slate-500 pt-1.5">
                    প্রধান শিক্ষকের স্বাক্ষর ও সীল
                  </div>
                  <p className="text-xs font-medium text-slate-600 mt-0.5">
                    {school?.headTeacherName || schoolName}
                  </p>
                </div>

                <div className="self-end text-center">
                  <div className="border-t-2 border-slate-500 pt-1.5">
                    সহকারী উপজেলা শিক্ষা অফিসার (ATEO)
                  </div>
                  <p className="text-xs font-medium text-slate-600 mt-0.5">
                    স্বাক্ষর, সীল ও তারিখ
                  </p>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
