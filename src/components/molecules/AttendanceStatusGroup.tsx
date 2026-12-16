import type { AttendanceStatus } from "../../types";

export interface AttendanceStatusGroupProps {
  readonly status: AttendanceStatus | undefined;
  readonly onSelect: (status: AttendanceStatus) => void;
  readonly disabled?: boolean | undefined;
  readonly studentName?: string | undefined;
}

const OPTIONS: readonly {
  readonly value: AttendanceStatus;
  readonly label: string;
  readonly activeClass: string;
}[] = [
  {
    value: "present",
    label: "উপস্থিত",
    activeClass:
      "bg-emerald-700 dark:bg-emerald-600 text-white shadow-sm border-emerald-700 dark:border-emerald-500",
  },
  {
    value: "absent",
    label: "অনুপস্থিত",
    activeClass:
      "bg-rose-600 dark:bg-rose-600 text-white shadow-sm border-rose-600 dark:border-rose-500",
  },
  {
    value: "leave",
    label: "ছুটি",
    activeClass:
      "bg-amber-600 dark:bg-amber-600 text-white shadow-sm border-amber-600 dark:border-amber-500",
  },
];

/**
 * Present/Absent/Leave segmented button group molecule with 44px touch targets.
 */
export function AttendanceStatusGroup({
  status,
  onSelect,
  disabled = false,
  studentName,
}: AttendanceStatusGroupProps) {
  return (
    <div
      className="grid grid-cols-3 md:inline-grid w-full md:w-auto items-center gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800"
      role="group"
      aria-label={studentName ? `${studentName} উপস্থিতি` : "উপস্থিতি"}
    >
      {OPTIONS.map((opt) => {
        const active = status === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onSelect(opt.value)}
            className={`min-h-[44px] md:min-w-[84px] px-2.5 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold text-center whitespace-nowrap transition-colors duration-150 border focus-visible:outline-2 focus-visible:outline-emerald-600 ${
              active
                ? opt.activeClass
                : "bg-white/90 dark:bg-slate-900/80 border-slate-200/70 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white"
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
