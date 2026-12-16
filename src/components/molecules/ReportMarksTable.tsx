import { getClassAssessmentPolicy } from "../../lib/assessmentSplit";
import { toBn } from "../../lib/numerals";
import type { SubjectMarkRow } from "../../lib/reportCard";

export interface ReportMarksTableProps {
  readonly rows: readonly SubjectMarkRow[];
  readonly classId: number;
}

function gradeBadgeClass(grade: string): string {
  if (grade === "A+") {
    return "inline-flex items-center justify-center min-w-[2rem] px-1.5 py-0.5 rounded-full bg-emerald-100 text-bd-green-950 border border-emerald-300/80 font-extrabold";
  }
  if (grade === "A" || grade === "A-") {
    return "inline-flex items-center justify-center min-w-[2rem] px-1.5 py-0.5 rounded-full bg-emerald-50 text-bd-green-900 border border-emerald-200 font-extrabold";
  }
  if (grade === "F") {
    return "inline-flex items-center justify-center min-w-[2rem] px-1.5 py-0.5 rounded-full bg-rose-100 text-bd-red-700 border border-rose-300/80 font-extrabold";
  }
  return "font-extrabold text-bd-green-950";
}

/**
 * Two-part Formative (ধারাবাহিক) & Summative (সামষ্টিক) scholastic evaluation table
 * aligned with Bangladesh Primary Education (NCTB/DPE) Class 1-5 guidelines.
 */
export function ReportMarksTable({ rows, classId }: ReportMarksTableProps) {
  const policy = getClassAssessmentPolicy(classId);

  return (
    <div className="rc-marks mt-2.5">
      <div className="rounded-lg border border-bd-green-800/45 bg-white shadow-2xs overflow-hidden print:overflow-visible print:shadow-none">
        {/* Full-width Sovereign Bottle-Green & Royal Gold Section Header Bar */}
        <div className="rc-marks-title bg-gradient-to-r from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white px-3 py-2 sm:py-1.5 border-b border-amber-400/60 flex flex-col sm:flex-row sm:items-center sm:justify-between print:flex-row print:items-center print:justify-between gap-1.5 text-xs sm:text-sm font-heading font-bold">
          <span className="min-w-0 inline-flex items-center justify-center sm:justify-start print:justify-start gap-1.5 text-center sm:text-left print:text-left leading-snug">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0"
            />
            <span className="break-words">
              বিষয়ভিত্তিক মূল্যায়ন (ধারাবাহিক ও সামষ্টিক)
            </span>
          </span>
          <span className="self-center sm:self-auto shrink-0 px-2.5 py-0.5 rounded-full bg-white/10 border border-amber-300/40 text-xs font-semibold text-amber-100 text-center leading-snug whitespace-normal sm:whitespace-nowrap print:whitespace-nowrap">
            {policy.shortLabelBn} • পূর্ণমান ১০০
          </span>
        </div>

        <div className="sm:hidden print:hidden bg-emerald-50/70 border-b border-bd-green-700/20 px-3 py-1 text-micro font-semibold text-bd-green-900 text-center">
          ডানে-বামে স্ক্রল করে সব কলাম দেখুন ↔
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="বিষয়ভিত্তিক মূল্যায়ন (ধারাবাহিক ও সামষ্টিক) টেবিল"
          className="overflow-x-auto print:block print:overflow-visible"
        >
          <table className="w-full min-w-[600px] print:min-w-0 border-collapse text-xs sm:text-sm leading-5">
            <thead>
              <tr className="bg-emerald-50/90 text-bd-green-950 border-b border-bd-green-700/40">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-emerald-50 print:static print:bg-transparent border-r border-bd-green-700/30 px-2.5 py-1.5 text-left font-heading font-extrabold"
                >
                  বিষয়
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-14"
                >
                  পূর্ণমান
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-20"
                >
                  গাঠনিক / ধারাবাহিক
                  <span className="block text-micro font-semibold text-bd-green-800 print:text-bd-green-100">
                    ({toBn(policy.formativePct)}%)
                  </span>
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-20"
                >
                  সামষ্টিক
                  <span className="block text-micro font-semibold text-bd-green-800 print:text-bd-green-100">
                    ({toBn(policy.summativePct)}%)
                  </span>
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-16"
                >
                  প্রাপ্ত নম্বর
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-16"
                >
                  শতকরা (%)
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-16"
                >
                  জিপিএ (GPA)
                </th>
                <th
                  scope="col"
                  className="border-r border-bd-green-700/30 px-1.5 py-1.5 text-center font-heading font-extrabold w-14"
                >
                  গ্রেড
                </th>
                <th
                  scope="col"
                  className="px-2 py-1.5 text-center font-heading font-extrabold"
                >
                  মন্তব্য
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-bd-green-700/25">
              {rows.map((r) => (
                <tr
                  key={r.name}
                  className="even:bg-emerald-50/30 hover:bg-emerald-50/50 transition-colors"
                >
                  <td className="sticky left-0 bg-white print:static print:bg-transparent border-r border-bd-green-700/25 px-2.5 py-1.5 font-heading font-bold text-gray-900 text-left">
                    {r.name}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                    {toBn(r.full)}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                    {r.formative === "—"
                      ? "—"
                      : `${toBn(r.formative)}/${toBn(r.formativeFull)}`}
                    {r.formativeOnly && (
                      <span className="block text-micro font-semibold text-bd-green-800">
                        (১০০% ধারাবাহিক)
                      </span>
                    )}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                    {r.formativeOnly ? (
                      <span className="text-micro font-medium text-slate-500">
                        প্রযোজ্য নয়
                      </span>
                    ) : r.summative === "—" ? (
                      "—"
                    ) : (
                      `${toBn(r.summative)}/${toBn(r.summativeFull)}`
                    )}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center font-extrabold text-bd-green-950 tabular-nums">
                    {r.obtained === "—" ? "—" : toBn(r.obtained)}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-semibold tabular-nums">
                    {r.pct === "—" ? "—" : `${toBn(r.pct)}%`}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center font-extrabold text-gray-900 tabular-nums">
                    {r.gpa === "—" ? "—" : toBn(r.gpa)}
                  </td>
                  <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center">
                    <span className={gradeBadgeClass(r.grade)}>{r.grade}</span>
                  </td>
                  <td className="px-2 py-1.5 text-center text-slate-800 font-semibold">
                    {r.remark}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
