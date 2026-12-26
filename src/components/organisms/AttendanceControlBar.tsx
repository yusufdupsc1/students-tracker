import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import { CheckIcon, ChevronDownIcon } from "../atoms";

export interface AttendanceControlBarProps {
  readonly classes: ClassConfig[];
  readonly students: Student[];
  readonly classId: number;
  readonly date: string;
  readonly classStudentsCount: number;
  readonly canSaveAttendance: boolean;
  readonly saving: boolean;
  readonly onClassChange: (id: number) => void;
  readonly onDateChange: (date: string) => void;
  readonly onMarkAllPresent: () => void;
}

/**
 * Class selector tabs, date picker, mark-all-present, and live auto-save status bar for AttendanceWidget.
 */
export function AttendanceControlBar({
  classes,
  students,
  classId,
  date,
  classStudentsCount,
  canSaveAttendance,
  saving,
  onClassChange,
  onDateChange,
  onMarkAllPresent,
}: AttendanceControlBarProps) {
  return (
    <div className="space-y-3.5">
      {classes.length > 1 && (
        <div
          role="tablist"
          aria-label="শ্রেণি তালিকা"
          className="flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-1 -mx-1 px-1"
        >
          {classes.map((c) => {
            const clsCount = students.filter((s) => s.classId === c.id).length;
            const isActive = classId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onClassChange(c.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold transition-all border whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-600 ${
                  isActive
                    ? "bg-gradient-to-r from-bd-green-800 to-emerald-700 text-white border-emerald-700/80 shadow-sm"
                    : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/90 dark:border-slate-700/80 hover:bg-emerald-50/70 dark:hover:bg-slate-800 hover:border-emerald-300/70 dark:hover:border-emerald-700/60"
                }`}
              >
                <span>{c.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-micro font-bold tabular-nums ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-slate-200/80 dark:bg-slate-700/90 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {toBn(clsCount)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/40 p-3.5 sm:p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
          <label className="block xl:col-span-3">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              শ্রেণি নির্বাচন করুন
            </span>
            <div className="relative">
              <select
                value={classId}
                onChange={(e) => onClassChange(Number(e.target.value))}
                aria-label="উপস্থিতির শ্রেণি নির্বাচন"
                className="w-full appearance-none rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 pr-9 min-h-[44px] text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition-all"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 pointer-events-none">
                <ChevronDownIcon className="w-4 h-4" />
              </span>
            </div>
          </label>

          <label className="block xl:col-span-3">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 tabular-nums">
              তারিখ ({toBn(date)})
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => onDateChange(e.target.value)}
              aria-label="উপস্থিতির তারিখ"
              className="w-full rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 min-h-[44px] text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition-all tabular-nums"
            />
          </label>

          <button
            type="button"
            onClick={onMarkAllPresent}
            disabled={!canSaveAttendance || saving || classStudentsCount === 0}
            className="xl:col-span-3 w-full rounded-xl bg-gradient-to-r from-bd-green-800 to-emerald-700 hover:from-bd-green-900 hover:to-emerald-800 active:scale-[0.99] text-white min-h-[44px] py-2.5 px-4 text-sm font-bold shadow-sm inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-emerald-600"
          >
            <CheckIcon size={16} className="shrink-0" />
            <span>সবাই উপস্থিত</span>
          </button>

          <div
            aria-live="polite"
            className={`xl:col-span-3 w-full rounded-xl border min-h-[44px] py-2.5 px-3.5 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              canSaveAttendance
                ? "border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300"
                : "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300"
            }`}
          >
            {saving ? (
              <span
                className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"
                aria-hidden="true"
              />
            ) : (
              <CheckIcon
                size={15}
                className={
                  canSaveAttendance
                    ? "text-emerald-700 dark:text-emerald-400 shrink-0"
                    : "text-slate-500 dark:text-slate-400 shrink-0"
                }
              />
            )}
            <span className="truncate">
              {saving
                ? "অটো-সেভ হচ্ছে…"
                : canSaveAttendance
                  ? "অটো-সেভ ও লাইভ সিঙ্ক চালু"
                  : "শুধু দেখার অনুমতি"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
