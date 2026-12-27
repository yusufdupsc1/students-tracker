import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  computeClassSubjectMatrix,
  getTermLabel,
} from "../../lib/dashboardTermAnalytics";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student, TermKey } from "../../types";

interface ClassSubjectMatrixCardProps {
  readonly classes: readonly ClassConfig[];
  readonly students: readonly Student[];
  readonly term: TermKey;
  readonly passMarkPct: number;
}

const BAND_STYLES = {
  strong:
    "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60",
  good: "bg-sky-50/70 dark:bg-sky-950/40 border-sky-200/80 dark:border-sky-800/60 text-sky-950 dark:text-sky-200 hover:bg-sky-100/80 dark:hover:bg-sky-900/50",
  risk: "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60",
  empty:
    "bg-gray-50/60 dark:bg-slate-800/40 border-gray-200/70 dark:border-slate-800 text-slate-400 dark:text-slate-500",
} as const;

/**
 * Class x Subject Performance Heatmap Table for the Dashboard.
 * Lets headteachers spot which exact class is weak in a subject and jump
 * straight into Data Entry with 1 tap.
 */
export function ClassSubjectMatrixCard({
  classes,
  students,
  term,
  passMarkPct,
}: ClassSubjectMatrixCardProps) {
  const matrix = useMemo(
    () => computeClassSubjectMatrix(classes, students, term, passMarkPct),
    [classes, students, term, passMarkPct],
  );

  if (matrix.subjects.length === 0 || matrix.rows.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="বিষয়ভিত্তিক শ্রেণি তুলনা"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-soft overflow-hidden"
    >
      <div className="px-4 py-3.5 sm:px-5 border-b border-gray-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-heading font-bold text-slate-900 dark:text-slate-100">
              বিষয়ভিত্তিক শ্রেণি তুলনা
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-bd-green-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {getTermLabel(term)}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            প্রতিটি ঘরের গড় ও পাসের হার • যেকোনো ঘরে ট্যাপ করে সরাসরি নম্বর এন্ট্রি
            খুলুন
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-micro font-semibold">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            ≥ ৮০% শক্তিশালী
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
            ৫০–৭৯% মধ্যম
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            &lt; ৫০% দুর্বল
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-gray-50/80 dark:bg-slate-950/60 border-b border-gray-200 dark:border-slate-800">
              <th className="sticky left-0 z-10 bg-gray-50 dark:bg-slate-950 px-3.5 py-2.5 text-left font-heading font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap border-r border-gray-200 dark:border-slate-800">
                শ্রেণি
              </th>
              {matrix.subjects.map((subj) => (
                <th
                  key={subj}
                  className="px-2.5 py-2.5 text-center font-heading font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap min-w-24"
                >
                  {subj}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
            {matrix.rows.map((row) => (
              <tr key={row.classId}>
                <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3.5 py-2.5 whitespace-nowrap border-r border-gray-100 dark:border-slate-800">
                  <div className="font-heading font-bold text-slate-900 dark:text-slate-100">
                    {row.className}
                  </div>
                  <div className="text-micro text-slate-500 dark:text-slate-400 tabular-nums">
                    {toBn(row.studentCount)} জন
                  </div>
                </td>
                {matrix.subjects.map((subj) => {
                  const cell = row.cells[subj];
                  if (!cell || cell.band === "empty" || cell.avgPct == null) {
                    return (
                      <td key={subj} className="p-1.5 text-center">
                        <div
                          className={`min-h-[44px] rounded-xl border flex items-center justify-center text-xs ${BAND_STYLES.empty}`}
                        >
                          —
                        </div>
                      </td>
                    );
                  }

                  return (
                    <td key={subj} className="p-1.5 text-center">
                      <Link
                        to={`/app/data-entry?classId=${row.classId}&term=${term}`}
                        className={`min-h-[44px] px-2 py-1.5 rounded-xl border flex flex-col items-center justify-center transition-colors tabular-nums ${BAND_STYLES[cell.band]}`}
                      >
                        <span className="text-sm font-heading font-extrabold leading-tight">
                          {toBn(Math.round(cell.avgPct))}%
                        </span>
                        <span className="text-micro opacity-85 leading-tight">
                          পাস {toBn(Math.round(cell.passRatePct ?? 0))}%
                        </span>
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
