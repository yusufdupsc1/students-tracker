import { toBn } from "../../lib/numerals";
import { CalendarIcon } from "../atoms";

export interface AttendanceSummaryHeaderProps {
  readonly present: number;
  readonly total: number;
  readonly absent: number;
  readonly leave: number;
}

export function AttendanceSummaryHeader({
  present,
  total,
  absent,
  leave,
}: AttendanceSummaryHeaderProps) {
  const presentPct = total > 0 ? Math.round((present / total) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-bd-green-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-xs">
            <CalendarIcon size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="font-heading font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 leading-snug">
              দৈনিক উপস্থিতি রেজিস্টার
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              এক ক্লিকে হাজিরা নিন — স্বয়ংক্রিয়ভাবে সংরক্ষিত হবে
            </p>
          </div>
        </div>

        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-2 sm:justify-end"
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
            <span
              className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0"
              aria-hidden="true"
            />
            <span>
              উপস্থিত {toBn(present)}/{toBn(total)}
            </span>
            {total > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-emerald-200/70 dark:bg-emerald-900/80 text-emerald-950 dark:text-emerald-100 text-micro font-extrabold">
                {toBn(presentPct)}%
              </span>
            )}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-bold tabular-nums transition-colors duration-150 ${
              absent > 0
                ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200"
                : "bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/70 text-slate-500 dark:text-slate-400"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                absent > 0 ? "bg-rose-500" : "bg-slate-400 dark:bg-slate-500"
              }`}
              aria-hidden="true"
            />
            অনুপস্থিত {toBn(absent)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-bold tabular-nums transition-colors duration-150 ${
              leave > 0
                ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
                : "bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/70 text-slate-500 dark:text-slate-400"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                leave > 0 ? "bg-amber-500" : "bg-slate-400 dark:bg-slate-500"
              }`}
              aria-hidden="true"
            />
            ছুটি {toBn(leave)}
          </span>
        </div>
      </div>

      {total > 0 && (
        <div
          className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800/90 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-bd-green-700 via-emerald-600 to-teal-500 transition-[width] duration-300"
            style={{ width: `${Math.min(100, Math.max(0, presentPct))}%` }}
          />
        </div>
      )}
    </div>
  );
}
