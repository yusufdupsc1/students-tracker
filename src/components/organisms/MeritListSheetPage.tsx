import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import { AppLogoMark } from "../atoms/AppLogoMark";

export interface MeritRow {
  readonly student: Student;
  readonly rank: number | null;
  readonly total: number;
  readonly fullMarks: number;
  readonly avgPct: number;
  readonly gpa: number;
  readonly grade: string;
  readonly result: "Pass" | "Fail" | "Incomplete";
}

export interface MeritSummaryStats {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly passRate: number;
  readonly highest: number;
}

export interface MeritListSheetPageProps {
  readonly schoolName: string;
  readonly schoolLocation: string;
  readonly examTitle: string;
  readonly academicYear: string;
  readonly classConfig: ClassConfig;
  readonly safeLogo: string | null | undefined;
  readonly safeHeadSig: string | null | undefined;
  readonly safeSchoolSeal: string | null | undefined;
  readonly topThree: readonly MeritRow[];
  readonly displayedMeritRows: readonly MeritRow[];
  readonly summaryStats: MeritSummaryStats;
}

function padBn(n: number): string {
  return toBn(n < 10 ? `0${n}` : `${n}`);
}

const PODIUM_STYLES = [
  {
    place: "১ম স্থান",
    badge: "bg-amber-50 border-amber-500 text-amber-950",
    frame: "border-amber-500",
  },
  {
    place: "২য় স্থান",
    badge: "bg-emerald-50 border-bd-green-700 text-bd-green-950",
    frame: "border-bd-green-700",
  },
  {
    place: "৩য় স্থান",
    badge: "bg-slate-50 border-slate-500 text-slate-900",
    frame: "border-slate-500",
  },
] as const;

/**
 * Printable A4 Notice-Board Merit List & Top-3 Honour Roll (dark-mode-safe Sovereign Paper).
 */
export function MeritListSheetPage({
  schoolName,
  schoolLocation,
  examTitle,
  academicYear,
  classConfig,
  safeLogo,
  safeHeadSig,
  safeSchoolSeal,
  topThree,
  displayedMeritRows,
  summaryStats,
}: MeritListSheetPageProps) {
  return (
    <div className="doc-cert-sheet bg-white text-slate-900 rounded-2xl shadow-xl ring-1 ring-slate-200 overflow-hidden print:rounded-none print:shadow-none print:ring-0 border-[1.5px] border-bd-green-800">
      <div
        aria-hidden="true"
        className="h-1.5 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800"
      />
      <div className="bg-emerald-50 px-3.5 sm:px-5 py-3.5 border-b border-emerald-200 flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          {safeLogo ? (
            <img
              src={safeLogo}
              alt={schoolName}
              className="w-11 h-11 rounded-full object-contain bg-white ring-1 ring-emerald-700/30 p-0.5 shrink-0"
            />
          ) : (
            <AppLogoMark className="w-11 h-11 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-950 leading-snug break-words">
              {schoolName}
            </h3>
            {schoolLocation && (
              <p className="text-xs font-semibold text-slate-700 break-words">
                {schoolLocation}
              </p>
            )}
            <p className="text-xs font-bold text-bd-green-900 mt-0.5 break-words">
              {examTitle} — {academicYear} • শ্রেণি: {classConfig.name}
            </p>
          </div>
        </div>
        <span className="shrink-0 self-start sm:self-center px-3 py-1 rounded-lg bg-amber-50 border-2 border-amber-500 text-amber-950 text-xs font-heading font-extrabold whitespace-nowrap">
          নোটিশ বোর্ড মেধাতালিকা
        </span>
      </div>

      <div className="p-3.5 sm:p-5 print:p-3 space-y-3.5 print:space-y-2.5">
        {topThree.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-heading font-extrabold text-bd-green-950">
              কৃতী শিক্ষার্থী সম্মাননা (শীর্ষ ৩)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2.5">
              {topThree.map((entry, idx) => {
                const style = PODIUM_STYLES[idx] ?? PODIUM_STYLES[2];
                return (
                  <div
                    key={entry.student.id}
                    className={`rounded-xl border-2 ${style.frame} bg-white p-2.5 text-center space-y-1`}
                  >
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full border text-micro font-heading font-extrabold ${style.badge}`}
                    >
                      {style.place}
                    </span>
                    <p className="text-sm font-heading font-extrabold text-slate-950 truncate">
                      {entry.student.name}
                    </p>
                    <p className="text-xs font-semibold text-slate-700 tabular-nums">
                      রোল: {padBn(entry.student.roll)} • নম্বর:{" "}
                      <b className="text-bd-green-950">
                        {toBn(entry.total)}/{toBn(entry.fullMarks)}
                      </b>
                    </p>
                    <p className="text-micro font-bold text-amber-950 tabular-nums">
                      {toBn(entry.avgPct.toFixed(1))}% • গ্রেড {entry.grade} (GPA{" "}
                      {toBn(entry.gpa.toFixed(2))})
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-2 text-center bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs">
          <div>
            <span className="block text-micro text-slate-600 font-semibold">
              মোট পরীক্ষার্থী
            </span>
            <b className="text-sm font-heading text-slate-950 tabular-nums">
              {toBn(summaryStats.total)} জন
            </b>
          </div>
          <div>
            <span className="block text-micro text-slate-600 font-semibold">
              উত্তীর্ণ
            </span>
            <b className="text-sm font-heading text-bd-green-950 tabular-nums">
              {toBn(summaryStats.passed)} জন
            </b>
          </div>
          <div>
            <span className="block text-micro text-slate-600 font-semibold">
              পাশের হার
            </span>
            <b className="text-sm font-heading text-amber-950 tabular-nums">
              {toBn(summaryStats.passRate)}%
            </b>
          </div>
          <div>
            <span className="block text-micro text-slate-600 font-semibold">
              সর্বোচ্চ নম্বর
            </span>
            <b className="text-sm font-heading text-bd-green-950 tabular-nums">
              {toBn(summaryStats.highest)}
            </b>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 print:overflow-visible">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-emerald-50 text-bd-green-950 border-b-2 border-bd-green-800">
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  মেধাক্রম
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  রোল
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-left font-heading font-extrabold whitespace-nowrap">
                  শিক্ষার্থীর নাম
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  প্রাপ্ত নম্বর
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  শতকরা
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  গ্রেড (GPA)
                </th>
                <th className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold whitespace-nowrap">
                  ফলাফল
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {displayedMeritRows.map((row) => (
                <tr
                  key={row.student.id}
                  className={
                    row.rank && row.rank <= 3
                      ? "bg-amber-50/50 font-semibold"
                      : "bg-white"
                  }
                >
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-heading font-extrabold text-bd-green-950 tabular-nums whitespace-nowrap">
                    {row.rank ? (
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-extrabold ${
                          row.rank <= 3
                            ? "bg-amber-50 border border-amber-500 text-amber-950"
                            : "text-bd-green-950"
                        }`}
                      >
                        {toBn(row.rank)}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                    {padBn(row.student.roll)}
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 font-heading font-bold text-slate-950 whitespace-nowrap print:whitespace-normal">
                    {row.student.name}
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {toBn(row.total)}/{toBn(row.fullMarks)}
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center text-slate-800 tabular-nums whitespace-nowrap">
                    {toBn(row.avgPct.toFixed(1))}%
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-bold text-bd-green-950 tabular-nums whitespace-nowrap">
                    {row.grade} ({toBn(row.gpa.toFixed(2))})
                  </td>
                  <td className="py-2 px-2.5 print:px-1.5 print:py-1 text-center font-bold whitespace-nowrap">
                    {row.result === "Pass" ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-bd-green-900">
                        উত্তীর্ণ
                      </span>
                    ) : row.result === "Fail" ? (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-amber-50 border border-bd-red-700/40 text-bd-red-700">
                        অনুত্তীর্ণ
                      </span>
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded-full bg-slate-50 border border-slate-300 text-slate-600">
                        অসম্পূর্ণ
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-8 pt-6 items-end">
          <div className="text-center">
            <div className="h-9" />
            <div className="border-t border-slate-600 pt-1 text-xs font-bold text-slate-900">
              শ্রেণি শিক্ষক
            </div>
          </div>
          <div className="text-center">
            <div className="h-9 flex items-end justify-center gap-2">
              {safeSchoolSeal && (
                <img
                  src={safeSchoolSeal}
                  alt="বিদ্যালয়ের সিল"
                  className="h-9 w-9 object-contain opacity-90"
                />
              )}
              {safeHeadSig && (
                <img
                  src={safeHeadSig}
                  alt="প্রধান শিক্ষকের স্বাক্ষর"
                  className="h-8 max-w-24 object-contain"
                />
              )}
            </div>
            <div className="border-t border-slate-600 pt-1 text-xs font-bold text-slate-900">
              প্রধান শিক্ষক
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
