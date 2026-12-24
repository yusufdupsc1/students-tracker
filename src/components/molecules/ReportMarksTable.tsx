import { getClassAssessmentPolicy } from "../../lib/assessmentSplit";
import { toBn } from "../../lib/numerals";
import type { SubjectMarkRow } from "../../lib/reportCard";

export interface ReportMarksTableProps {
  readonly rows: readonly SubjectMarkRow[];
  readonly classId: number;
}

/**
 * Two-part Formative (ধারাবাহিক) & Summative (সামষ্টিক) scholastic evaluation table
 * aligned with Bangladesh Primary Education (NCTB/DPE) Class 1-5 guidelines.
 */
export function ReportMarksTable({ rows, classId }: ReportMarksTableProps) {
  const policy = getClassAssessmentPolicy(classId);

  return (
    <div className="rc-marks mt-2.5">
      <div
        tabIndex={0}
        role="region"
        aria-label="বিষয়ভিত্তিক মূল্যায়ন (ধারাবাহিক ও সামষ্টিক) টেবিল"
        className="overflow-x-auto print:block print:overflow-visible rounded-md border border-bd-green-700/60"
      >
        {/* Full-width Dark Bottle-Green Section Header Bar */}
        <div className="rc-marks-title bg-bd-green-900 text-white px-3 py-1.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-heading font-bold">
          <span className="flex-1 text-center">
            বিষয়ভিত্তিক মূল্যায়ন (ধারাবাহিক ও সামষ্টিক)
          </span>
          <span className="text-xs font-semibold text-emerald-100 whitespace-nowrap">
            {policy.shortLabelBn}
          </span>
        </div>

        <table className="w-full min-w-[600px] print:min-w-0 border-collapse text-xs sm:text-sm leading-5">
          <thead>
            <tr className="bg-emerald-50 text-bd-green-950 border-b border-bd-green-700/40">
              <th
                scope="col"
                className="border-r border-bd-green-700/30 px-2.5 py-1.5 text-left font-heading font-extrabold"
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
                ধারাবাহিক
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
                className="even:bg-bd-green-50/25 hover:bg-bd-green-50/40 transition-colors"
              >
                <td className="border-r border-bd-green-700/25 px-2.5 py-1.5 font-heading font-bold text-gray-900 text-left">
                  {r.name}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                  {toBn(r.full)}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                  {r.formative === "—"
                    ? "—"
                    : `${toBn(r.formative)}/${toBn(r.formativeFull)}`}
                </td>
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center text-slate-800 font-bold tabular-nums">
                  {r.summative === "—"
                    ? "—"
                    : `${toBn(r.summative)}/${toBn(r.summativeFull)}`}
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
                <td className="border-r border-bd-green-700/25 px-1.5 py-1.5 text-center font-extrabold">
                  <span
                    className={
                      r.grade === "F" ? "text-bd-red-700" : "text-bd-green-950"
                    }
                  >
                    {r.grade}
                  </span>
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
  );
}
