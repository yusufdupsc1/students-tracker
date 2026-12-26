import type { GradingScaleRow } from "../../types";

export type ScaleRowLocal = GradingScaleRow & { _uid: string };

interface SettingsGradingScaleCardProps {
  scaleSorted: readonly ScaleRowLocal[];
  scaleCount: number;
  scaleDuplicate: boolean;
  scaleValid: boolean;
  onAddRow: () => void;
  onUpdateRow: (uid: string, patch: Partial<GradingScaleRow>) => void;
  onRemoveRow: (uid: string) => void;
}

export function SettingsGradingScaleCard({
  scaleSorted,
  scaleCount,
  scaleDuplicate,
  scaleValid,
  onAddRow,
  onUpdateRow,
  onRemoveRow,
}: SettingsGradingScaleCardProps) {
  return (
    <section className="glass-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-lg font-heading font-semibold text-bd-green-900 dark:text-emerald-300">
          গ্রেড স্কেল
        </h2>
        <button
          type="button"
          className="btn-primary rounded-lg px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap"
          onClick={onAddRow}
        >
          + সারি যোগ করুন
        </button>
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label="গ্রেড স্কেল কনফিগারেশন টেবিল"
        className="overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
      >
        <table className="w-full text-left border-collapse">
          <caption className="sr-only">গ্রেড স্কেল ও শতাংশ হার</caption>
          <thead>
            <tr className="text-xs sm:text-sm text-bd-green-800 dark:text-emerald-300 bg-bd-green-50/50 dark:bg-slate-800/80">
              <th className="py-2.5 px-2 sm:px-3 font-semibold">ন্যূনতম %</th>
              <th className="py-2.5 px-2 sm:px-3 font-semibold">GPA</th>
              <th className="py-2.5 px-2 sm:px-3 font-semibold">গ্রেড</th>
              <th className="py-2.5 px-2 sm:px-3 text-right font-semibold">
                অ্যাকশন
              </th>
            </tr>
          </thead>
          <tbody>
            {scaleSorted.map((r) => (
              <tr
                key={r._uid}
                className="border-t border-bd-green-100 dark:border-slate-800"
              >
                <td className="py-2 px-2 sm:px-3">
                  <input
                    type="number"
                    className="w-full max-w-[76px] sm:max-w-[96px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none tabular-nums"
                    value={r.minPercent}
                    onChange={(e) =>
                      onUpdateRow(r._uid, {
                        minPercent: Number(e.target.value),
                      })
                    }
                    aria-label={`ন্যূনতম % (${r.grade || "গ্রেড"})`}
                  />
                </td>
                <td className="py-2 px-2 sm:px-3">
                  <input
                    type="number"
                    step="0.01"
                    className="w-full max-w-[68px] sm:max-w-[84px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none tabular-nums"
                    value={r.gpa}
                    onChange={(e) =>
                      onUpdateRow(r._uid, { gpa: Number(e.target.value) })
                    }
                    aria-label={`GPA (${r.grade || "গ্রেড"})`}
                  />
                </td>
                <td className="py-2 px-2 sm:px-3">
                  <input
                    className="w-full max-w-[68px] sm:max-w-[84px] rounded-lg border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
                    value={r.grade}
                    onChange={(e) =>
                      onUpdateRow(r._uid, { grade: e.target.value })
                    }
                    aria-label={`গ্রেড (ন্যূনতম ${r.minPercent}%)`}
                  />
                </td>
                <td className="py-2 px-2 sm:px-3 text-right">
                  <button
                    type="button"
                    className="text-bd-red-600 dark:text-rose-400 text-xs sm:text-sm font-semibold hover:text-bd-red-800 dark:hover:text-rose-300 px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                    onClick={() => onRemoveRow(r._uid)}
                    aria-label={`সারি মুছুন (${r.grade || "গ্রেড"})`}
                  >
                    মুছুন
                  </button>
                </td>
              </tr>
            ))}
            {scaleSorted.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="py-3 px-3 text-slate-600 dark:text-slate-400 font-medium"
                >
                  কোনো সারি নেই
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {scaleDuplicate && (
        <p className="mt-3 text-sm text-bd-red-700 font-medium">
          ন্যূনতম % এর মান ডুপ্লিকেট হতে পারবে না (রেঞ্জ ওভারল্যাপ)।
        </p>
      )}
      {!scaleValid && !scaleDuplicate && (
        <p className="mt-3 text-sm text-bd-red-700 font-medium">
          {scaleCount === 0
            ? "কমপক্ষে একটি গ্রেড সারি থাকতে হবে।"
            : "সব সারিতে বৈধ % (০–১০০), GPA ও গ্রেড থাকতে হবে।"}
        </p>
      )}
      <p className="mt-3 text-xs text-slate-700 dark:text-slate-400 font-medium">
        এই টেবিলটিই গ্রেডের একমাত্র উৎস (single source of truth) — লোকালেই
        সংরক্ষিত।
      </p>
    </section>
  );
}
