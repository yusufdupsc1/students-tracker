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
    <>
      {classes.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {classes.map((c) => {
            const clsCount = students.filter((s) => s.classId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onClassChange(c.id)}
                className={`px-3 py-1.5 min-h-[44px] rounded-xl text-xs font-semibold transition-all ${
                  classId === c.id
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "bg-bg-secondary text-text-secondary hover:bg-bg-tertiary"
                }`}
              >
                {c.name} ({toBn(clsCount)})
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <label className="block">
          <span className="text-xs font-medium text-text-secondary">
            শ্রেণি নির্বাচন করুন
          </span>
          <div className="mt-1.5 relative">
            <select
              value={classId}
              onChange={(e) => onClassChange(Number(e.target.value))}
              aria-label="উপস্থিতির শ্রেণি নির্বাচন"
              className="w-full appearance-none rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 pr-9 min-h-[44px] text-sm text-text-primary focus:border-accent focus:outline-none"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none">
              <ChevronDownIcon className="w-4 h-4" />
            </span>
          </div>
        </label>

        <label className="block">
          <span className="text-xs font-medium text-text-secondary">
            তারিখ ({toBn(date)})
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
            aria-label="উপস্থিতির তারিখ"
            className="mt-1.5 w-full rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 min-h-[44px] text-sm text-text-primary focus:border-accent focus:outline-none"
          />
        </label>

        <button
          type="button"
          onClick={onMarkAllPresent}
          disabled={!canSaveAttendance || saving || classStudentsCount === 0}
          className="rounded-xl border border-border bg-surface-raised hover:bg-bg-secondary text-text-primary min-h-[44px] py-2.5 px-4 text-sm font-semibold transition-colors disabled:opacity-50"
        >
          সবাই উপস্থিত
        </button>

        <div
          aria-live="polite"
          className="rounded-xl border border-success/40 bg-success-subtle text-success min-h-[44px] py-2.5 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
        >
          <CheckIcon size={15} className="text-success" />
          <span>
            {saving
              ? "অটো-সেভ হচ্ছে…"
              : canSaveAttendance
                ? "অটো-সেভ ও লাইভ সিঙ্ক চালু"
                : "শুধু দেখার অনুমতি"}
          </span>
        </div>
      </div>
    </>
  );
}
