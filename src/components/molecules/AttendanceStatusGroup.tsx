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
    activeClass: "bg-bd-green-700 text-white font-bold shadow-xs",
  },
  {
    value: "absent",
    label: "অনুপস্থিত",
    activeClass: "bg-danger text-white font-bold shadow-xs",
  },
  {
    value: "leave",
    label: "ছুটি",
    activeClass: "bg-warning text-white font-bold shadow-xs",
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
      className="inline-flex items-center gap-1"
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
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs transition-all border ${
              active
                ? `${opt.activeClass} border-transparent`
                : "bg-surface border-border text-text-secondary hover:bg-surface-raised"
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
