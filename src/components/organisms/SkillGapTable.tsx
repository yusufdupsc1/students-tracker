import type { computeClassDailyAttendanceSummary } from "../../lib/attendance";
import type { SkillGapMatrixResult } from "../../lib/flnAnalytics";
import { toBn } from "../../lib/numerals";

export function getHeatColor(pct: number | null): string {
  if (pct == null) {
    return "bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-medium";
  }
  if (pct >= 50) return "bg-rose-500 text-white font-bold";
  if (pct >= 35)
    return "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-semibold";
  if (pct >= 20)
    return "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 font-semibold";
  return "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-medium";
}

export interface SkillGapTableProps {
  readonly matrix: SkillGapMatrixResult;
  readonly classAttendanceById: Map<
    number,
    ReturnType<typeof computeClassDailyAttendanceSummary>
  >;
  readonly overallAttendancePct: number | null | undefined;
}

/**
 * Matrix table organism displaying at-risk skill percentages per class and school aggregate.
 */
export function SkillGapTable({
  matrix,
  classAttendanceById,
  overallAttendancePct,
}: SkillGapTableProps) {
  return (
    <div
      className="overflow-x-auto pb-2 rounded-xl border border-border"
      tabIndex={0}
      role="region"
      aria-label="FLN স্কিল-গ্যাপ হিটম্যাপ ম্যাট্রিক্স"
    >
      <table className="w-full text-center border-collapse text-xs sm:text-sm">
        <thead>
          <tr className="bg-surface-raised border-b border-border text-text-primary">
            <th
              scope="col"
              className="py-2.5 px-3 text-left font-bold min-w-[110px] sm:min-w-[120px] align-middle"
            >
              শ্রেণি
            </th>
            {matrix.skills.map((st, idx) => (
              <th
                key={st.key}
                scope="col"
                className="py-2.5 px-2 font-semibold min-w-[100px] sm:min-w-[112px] align-top"
              >
                <div className="text-micro sm:text-xs leading-snug break-words">
                  {toBn(idx + 1)}. {st.label}
                </div>
                <div className="text-micro font-normal text-text-tertiary mt-1 tabular-nums whitespace-nowrap">
                  পূর্ণমান: {toBn(st.maxScore)}
                </div>
              </th>
            ))}
            <th
              scope="col"
              className="py-2.5 px-3 font-bold bg-bg-secondary min-w-[96px] align-middle leading-snug"
            >
              গড় ঝুঁকি %
            </th>
            <th
              scope="col"
              className="py-2.5 px-3 font-bold bg-success-subtle text-success min-w-[96px] align-middle whitespace-nowrap"
            >
              উপস্থিতি
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-hairline">
          {matrix.rows.map((row) => {
            const clsAtt = classAttendanceById.get(row.classId);
            return (
              <tr
                key={row.classId}
                className="hover:bg-surface-raised transition-colors"
              >
                <td className="py-2.5 px-3 text-left font-bold text-text-primary">
                  {row.className} শ্রেণি
                  <div className="text-micro font-normal text-text-secondary tabular-nums">
                    মূল্যায়ন: {toBn(row.evaluatedStudents)}/
                    {toBn(row.totalStudents)} জন
                  </div>
                </td>
                {matrix.skills.map((st) => {
                  const cell = row.tasks[st.key];
                  const pct = cell?.atRiskPct ?? null;
                  return (
                    <td key={st.key} className="p-1.5">
                      <div
                        className={`py-1.5 px-1.5 rounded-xl transition-colors ${getHeatColor(pct)}`}
                      >
                        <div className="text-xs sm:text-sm font-heading font-semibold tabular-nums">
                          {pct != null ? `${toBn(pct)}%` : "—"}
                        </div>
                        <div className="text-micro opacity-85 tabular-nums">
                          {cell && cell.evaluatedCount > 0
                            ? `${toBn(cell.atRiskCount)}/${toBn(cell.evaluatedCount)} জন`
                            : "অপেক্ষমান"}
                        </div>
                      </div>
                    </td>
                  );
                })}
                <td className="p-1.5 bg-surface-raised">
                  <div
                    className={`py-1.5 px-2 rounded-xl font-bold font-heading text-xs sm:text-sm tabular-nums ${getHeatColor(row.avgRiskPct)}`}
                  >
                    {row.avgRiskPct != null ? `${toBn(row.avgRiskPct)}%` : "—"}
                  </div>
                </td>
                <td className="p-1.5 bg-success-subtle/40">
                  <div className="py-1.5 px-2 rounded-xl bg-surface border border-success/30 tabular-nums">
                    <div className="text-xs sm:text-sm font-heading font-bold text-success">
                      {clsAtt?.cumulativePct != null
                        ? `${toBn(clsAtt.cumulativePct)}%`
                        : "—"}
                    </div>
                    <div className="text-micro text-text-secondary">
                      {clsAtt && clsAtt.recorded > 0
                        ? `আজ ${toBn(clsAtt.present)}/${toBn(clsAtt.total)}`
                        : "দৈনিক বাকি"}
                    </div>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-surface-raised border-t-2 border-border text-text-primary font-bold">
            <td className="py-2.5 px-3 text-left text-xs sm:text-sm">
              বিদ্যালয় সার্বিক গড়
            </td>
            {matrix.skills.map((st) => {
              const pct = matrix.schoolTasks[st.key]?.atRiskPct ?? null;
              return (
                <td key={st.key} className="p-1.5">
                  <div
                    className={`py-1 px-1.5 rounded-lg text-xs tabular-nums ${getHeatColor(pct)}`}
                  >
                    {pct != null ? `${toBn(pct)}%` : "—"}
                  </div>
                </td>
              );
            })}
            <td className="p-1.5 bg-bg-secondary text-center font-heading text-xs sm:text-sm tabular-nums">
              {matrix.overallRiskPct != null
                ? `${toBn(matrix.overallRiskPct)}%`
                : "—"}
            </td>
            <td className="p-1.5 bg-success-subtle text-center font-heading text-xs sm:text-sm font-bold text-success tabular-nums">
              {overallAttendancePct != null
                ? `${toBn(overallAttendancePct)}%`
                : "—"}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
