import type { AnnualSummary } from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import { promotionShortBn } from "../../lib/reportCard";

export interface ReportAnnualAverageTableProps {
  readonly annualSummary: AnnualSummary;
  readonly annualTotalObtained: number | null;
  readonly totalFull: number;
}

export function ReportAnnualAverageTable({
  annualSummary,
  annualTotalObtained,
  totalFull,
}: ReportAnnualAverageTableProps) {
  const hasAnyAnnualTerm = annualSummary.termsCompleted > 0;

  return (
    <div className="rc-annual-table mt-2.5 rounded-lg border border-bd-green-800/45 overflow-hidden print:overflow-visible bg-white shadow-2xs print:shadow-none">
      <div className="rc-annual-title bg-gradient-to-r from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white px-3 py-1.5 border-b border-amber-400/60 text-center text-xs sm:text-sm font-heading font-bold leading-snug">
        বার্ষিক গড় মূল্যায়ন ও ফলাফল হিসাব (Annual Average)
      </div>
      <div className="sm:hidden print:hidden bg-emerald-50/70 border-b border-bd-green-700/20 px-3 py-1 text-micro font-semibold text-bd-green-900 text-center">
        ডানে-বামে স্ক্রল করে সব কলাম দেখুন ↔
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="বার্ষিক গড় মূল্যায়ন ও ফলাফল হিসাব টেবিল"
        className="overflow-x-auto print:overflow-visible"
      >
        <table className="w-full min-w-[540px] print:min-w-0 border-collapse text-center text-xs sm:text-sm">
          <thead>
            <tr className="bg-emerald-50/90 text-bd-green-950 border-b border-bd-green-700/40 font-heading font-extrabold">
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                ১ম প্রান্তিক
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                ২য় প্রান্তিক
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                ৩য় প্রান্তিক
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                বার্ষিক মোট
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                বার্ষিক গড় (%)
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                বার্ষিক জিপিএ
              </th>
              <th className="border-r border-bd-green-700/30 px-1.5 py-1">
                চূড়ান্ত গ্রেড
              </th>
              <th className="px-1.5 py-1">পদোন্নতি / ফলাফল</th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-white font-bold text-gray-900 tabular-nums">
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {annualSummary.term1Pct != null
                  ? `${toBn(annualSummary.term1Pct.toFixed(1))}%`
                  : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {annualSummary.term2Pct != null
                  ? `${toBn(annualSummary.term2Pct.toFixed(1))}%`
                  : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {annualSummary.term3Pct != null
                  ? `${toBn(annualSummary.term3Pct.toFixed(1))}%`
                  : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {annualTotalObtained != null
                  ? `${toBn(annualTotalObtained)}/${toBn(totalFull)}`
                  : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {hasAnyAnnualTerm
                  ? `${toBn(annualSummary.weightedAvgPct.toFixed(2))}%`
                  : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {hasAnyAnnualTerm ? toBn(annualSummary.gpa.toFixed(2)) : "—"}
              </td>
              <td className="border-r border-bd-green-700/25 px-1.5 py-1.5">
                {hasAnyAnnualTerm ? annualSummary.grade : "—"}
              </td>
              <td className="px-1.5 py-1.5">
                {hasAnyAnnualTerm
                  ? promotionShortBn(annualSummary.result)
                  : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
