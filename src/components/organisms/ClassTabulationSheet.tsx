import { memo, useMemo } from "react";
import { NCTB_2026_ATTENDANCE_MIN_PERCENT } from "../../lib/assessmentSplit";
import { computeStudentAttendanceRate } from "../../lib/attendance";
import {
  calculateAnnualSummary,
  calculateAverage,
  calculateResult,
  calculateTotal,
  lookupGpaAndGrade,
} from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
  TermKey,
} from "../../types";
import { AppLogoMark } from "../atoms/AppLogoMark";

export type TabulationViewTerm = TermKey | "annual";

export interface ClassTabulationSheetProps {
  readonly school: School;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly scale: GradingScaleRow[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly ranks: Readonly<Record<string, number>>;
  readonly term: TabulationViewTerm;
}

const TERM_LABELS: Record<TabulationViewTerm, string> = {
  term1: "১ম প্রান্তিক মূল্যায়ন",
  term2: "২য় প্রান্তিক মূল্যায়ন",
  term3: "৩য় প্রান্তিক মূল্যায়ন",
  annual: "বার্ষিক সমন্বিত ফলাফল",
};

interface TabulationRowModel {
  readonly student: Student;
  readonly subjectValues: readonly string[];
  readonly total: number;
  readonly avgPct: number;
  readonly gpa: number;
  readonly grade: string;
  readonly rank: number | undefined;
  readonly attendancePct: number | null;
  readonly resultKey: "Pass" | "Fail" | "Incomplete";
}

/**
 * Sovereign Paper & Royal Emerald-Gold A4 Landscape Class Tabulation Sheet
 * (শ্রেণিভিত্তিক ট্যাবুলেশন শিট / ফলাফল রেজিস্টার) ready for DPE/ATEO inspection
 * and direct browser printing without Excel.
 */
export const ClassTabulationSheet = memo(function ClassTabulationSheet({
  school,
  classConfig,
  students,
  scale,
  attendanceRecords,
  ranks,
  term,
}: ClassTabulationSheetProps) {
  const isAnnual = term === "annual";
  const activeSubjects = useMemo(
    () => classConfig.subjects.filter((s) => s.fullMarks > 0),
    [classConfig.subjects],
  );
  const totalFullMarks = useMemo(
    () => activeSubjects.reduce((sum, s) => sum + s.fullMarks, 0),
    [activeSubjects],
  );

  const safeLogoUrl = validateLogoDataUrl(school.logoUrl);
  const safeSig = validateLogoDataUrl(school.headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(school.schoolSealUrl);

  const { rows, passCount, failCount, incompleteCount, highestAvg } =
    useMemo(() => {
      const attByStudent = new Map<string, AttendanceRecord[]>();
      for (const r of attendanceRecords) {
        const list = attByStudent.get(r.studentId);
        if (list) list.push(r);
        else attByStudent.set(r.studentId, [r]);
      }

      let pass = 0;
      let fail = 0;
      let incomplete = 0;
      let maxAvg = 0;

      const built: TabulationRowModel[] = students.map((student) => {
        const stRecords = attByStudent.get(student.id) ?? [];
        const att = computeStudentAttendanceRate(student, stRecords).pct;

        const annual = isAnnual
          ? calculateAnnualSummary(
              student,
              classConfig,
              scale,
              school.termWeights,
            )
          : null;

        const total = isAnnual
          ? Math.round(((annual?.weightedAvgPct ?? 0) / 100) * totalFullMarks)
          : calculateTotal(student, classConfig, term);
        const avgPct = isAnnual
          ? (annual?.weightedAvgPct ?? 0)
          : calculateAverage(student, classConfig, term);
        const { gpa, grade } =
          isAnnual && annual ? annual : lookupGpaAndGrade(avgPct, scale);
        const rawResult =
          isAnnual && annual
            ? annual.result
            : calculateResult(
                student,
                classConfig,
                scale,
                isAnnual ? undefined : term,
              );
        const resultKey: "Pass" | "Fail" | "Incomplete" =
          rawResult === "Pass"
            ? "Pass"
            : rawResult === "Fail"
              ? "Fail"
              : "Incomplete";

        if (resultKey === "Pass") pass += 1;
        else if (resultKey === "Fail") fail += 1;
        else incomplete += 1;
        if (avgPct > maxAvg) maxAvg = avgPct;

        let subjectValues: string[];
        if (isAnnual && annual) {
          subjectValues = [
            annual.term1Pct != null
              ? `${toBn(annual.term1Pct.toFixed(1))}%`
              : "—",
            annual.term2Pct != null
              ? `${toBn(annual.term2Pct.toFixed(1))}%`
              : "—",
            annual.term3Pct != null
              ? `${toBn(annual.term3Pct.toFixed(1))}%`
              : "—",
          ];
        } else {
          const termMarks = !isAnnual
            ? (student.termMarks?.[term] ??
              (term === "term1" ? student.marks : {}))
            : {};
          subjectValues = activeSubjects.map((subj) => {
            const val = termMarks[subj.name];
            return val != null ? toBn(val) : "—";
          });
        }

        return {
          student,
          subjectValues,
          total,
          avgPct,
          gpa,
          grade,
          rank: ranks[student.id],
          attendancePct: att,
          resultKey,
        };
      });

      return {
        rows: built,
        passCount: pass,
        failCount: fail,
        incompleteCount: incomplete,
        highestAvg: maxAvg,
      };
    }, [
      activeSubjects,
      attendanceRecords,
      classConfig,
      isAnnual,
      ranks,
      scale,
      school.termWeights,
      students,
      term,
      totalFullMarks,
    ]);

  const passRate =
    rows.length > 0 ? Math.round((passCount / rows.length) * 100) : 0;

  const addressLine = [
    school.village ? `গ্রাম: ${school.village}` : "",
    school.postOffice ? `পোস্ট: ${school.postOffice}` : "",
    school.upazila ? `উপজেলা: ${school.upazila}` : "",
    school.district ? `জেলা: ${school.district}` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  return (
    <section
      aria-label="শ্রেণিভিত্তিক ট্যাবুলেশন শিট"
      className="landscape-register-sheet rounded-2xl border border-emerald-900/20 bg-white text-slate-900 shadow-sm overflow-hidden print:rounded-none print:border-0 print:shadow-none"
    >
      {/* Top Sovereign Emerald-Gold Accent Bar */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 print:h-1"
      />

      <div className="p-4 sm:p-6 print:p-2 space-y-4 print:space-y-2.5">
        {/* Official School Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b-2 border-emerald-900/20 print:pb-2">
          <div className="flex items-center gap-3 min-w-0">
            {safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt="বিদ্যালয়ের লোগো"
                className="w-12 h-12 rounded-xl object-contain border border-emerald-900/15 bg-white p-1 shrink-0 print:w-10 print:h-10"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl border border-emerald-900/15 bg-emerald-50/60 flex items-center justify-center shrink-0 print:w-10 print:h-10">
                <AppLogoMark size={34} />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wide text-emerald-800 uppercase">
                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
              </p>
              <h2 className="text-lg sm:text-xl font-heading font-extrabold text-slate-900 leading-tight truncate print:text-base">
                {school.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
              </h2>
              {addressLine && (
                <p className="text-xs text-slate-600 truncate">{addressLine}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end shrink-0">
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-900 text-white text-xs font-heading font-bold">
              ট্যাবুলেশন শিট
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
              শ্রেণি: {classConfig.name}
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold">
              {TERM_LABELS[term]}
            </span>
            {school.academicYear && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold tabular-nums">
                শিক্ষাবর্ষ: {toBn(school.academicYear)}
              </span>
            )}
          </div>
        </header>

        {/* Compact Class KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 print:grid-cols-4 print:gap-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <p className="text-xs font-semibold text-slate-600">মোট শিক্ষার্থী</p>
            <p className="text-base sm:text-lg font-heading font-extrabold text-slate-900 tabular-nums">
              {toBn(rows.length)} জন
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
            <p className="text-xs font-semibold text-emerald-800">
              উত্তীর্ণ (পাসের হার)
            </p>
            <p className="text-base sm:text-lg font-heading font-extrabold text-emerald-900 tabular-nums">
              {toBn(passCount)} জন ({toBn(passRate)}%)
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
            <p className="text-xs font-semibold text-amber-800">
              সর্বোচ্চ গড় নম্বর
            </p>
            <p className="text-base sm:text-lg font-heading font-extrabold text-amber-900 tabular-nums">
              {toBn(highestAvg.toFixed(1))}%
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2">
            <p className="text-xs font-semibold text-rose-800">
              অনুত্তীর্ণ / অসম্পূর্ণ
            </p>
            <p className="text-base sm:text-lg font-heading font-extrabold text-rose-900 tabular-nums">
              {toBn(failCount)} / {toBn(incompleteCount)} জন
            </p>
          </div>
        </div>

        {/* Main Tabulation Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-300 print:overflow-visible">
          <table className="w-full border-collapse text-xs text-slate-900 tabular-nums">
            <thead>
              <tr className="bg-emerald-900 text-white text-xs font-heading">
                <th className="border border-emerald-800 px-2 py-2 text-center w-11">
                  রোল
                </th>
                <th className="border border-emerald-800 px-2.5 py-2 text-left sm:min-w-[140px]">
                  শিক্ষার্থীর নাম
                </th>
                {isAnnual ? (
                  <>
                    <th className="border border-emerald-800 px-2 py-2 text-center">
                      ১ম প্রান্তিক
                    </th>
                    <th className="border border-emerald-800 px-2 py-2 text-center">
                      ২য় প্রান্তিক
                    </th>
                    <th className="border border-emerald-800 px-2 py-2 text-center">
                      ৩য় প্রান্তিক
                    </th>
                  </>
                ) : (
                  activeSubjects.map((subj) => (
                    <th
                      key={subj.id}
                      className="border border-emerald-800 px-2 py-2 text-center"
                    >
                      <span className="block leading-tight">{subj.name}</span>
                      <span className="text-xs font-normal text-emerald-200">
                        ({toBn(subj.fullMarks)})
                      </span>
                    </th>
                  ))
                )}
                <th className="border border-emerald-800 px-2 py-2 text-center bg-emerald-950/60">
                  মোট
                  <span className="block text-xs font-normal text-emerald-200">
                    /{toBn(totalFullMarks)}
                  </span>
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  গড় %
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  জিপিএ
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  গ্রেড
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  মেধাক্রম
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  উপস্থিতি
                </th>
                <th className="border border-emerald-800 px-2 py-2 text-center">
                  ফলাফল
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const isTopThree = row.rank != null && row.rank <= 3;
                const lowAtt =
                  row.attendancePct != null &&
                  row.attendancePct < NCTB_2026_ATTENDANCE_MIN_PERCENT;

                return (
                  <tr
                    key={row.student.id}
                    className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                  >
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-bold text-slate-800">
                      {toBn(row.student.roll)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                      {row.student.name}
                    </td>
                    {row.subjectValues.map((val, sIdx) => (
                      <td
                        key={`${row.student.id}-s-${sIdx}`}
                        className="border border-slate-300 px-2 py-1.5 text-center"
                      >
                        {val}
                      </td>
                    ))}
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-extrabold text-emerald-950 bg-emerald-50/40">
                      {toBn(row.total)}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                      {toBn(row.avgPct.toFixed(1))}%
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-bold">
                      {toBn(row.gpa.toFixed(2))}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-extrabold text-slate-900">
                      {row.grade}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center">
                      {row.rank != null ? (
                        <span
                          className={`inline-flex items-center justify-center min-w-6 px-1.5 py-0.5 rounded-full text-xs font-extrabold ${
                            isTopThree
                              ? "bg-amber-100 text-amber-900 border border-amber-300"
                              : "text-slate-700"
                          }`}
                        >
                          {toBn(row.rank)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-center font-semibold ${
                        lowAtt
                          ? "text-rose-700 bg-rose-50/60"
                          : "text-slate-700"
                      }`}
                    >
                      {row.attendancePct != null
                        ? `${toBn(row.attendancePct)}%`
                        : "—"}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center">
                      {row.resultKey === "Pass" ? (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-xs">
                          উত্তীর্ণ
                        </span>
                      ) : row.resultKey === "Fail" ? (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 font-bold text-xs">
                          অনুত্তীর্ণ
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-xs">
                          অসম্পূর্ণ
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Official Signature Footer */}
        <div className="landscape-register-footer grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 print:grid-cols-3 print:pt-5 text-xs text-slate-800 font-bold">
          <div className="self-end text-center">
            <div className="border-t-2 border-slate-500 pt-1.5">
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
              {school.headTeacherName || "________________"}
            </p>
          </div>

          <div className="self-end text-center">
            <div className="border-t-2 border-slate-500 pt-1.5">
              সহকারী উপজেলা শিক্ষা অফিসার (ATEO)
            </div>
            <p className="text-xs font-medium text-slate-600 mt-0.5">
              পরিদর্শন মন্তব্য ও স্বাক্ষর
            </p>
          </div>
        </div>
      </div>
    </section>
  );
});
