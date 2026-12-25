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
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-heading font-bold text-base text-text-primary flex items-center gap-2">
        <span className="w-8 h-8 rounded-xl bg-accent-subtle text-accent flex items-center justify-center border border-border">
          <CalendarIcon size={16} />
        </span>
        দৈনিক উপস্থিতি
      </h3>
      <div aria-live="polite" className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-success-subtle border border-success/40 text-success text-xs font-bold">
          আজ উপস্থিত {toBn(present)} / মোট {toBn(total)}
        </span>
        {absent > 0 && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-danger-subtle border border-danger/40 text-danger text-xs font-bold">
            অনুপস্থিত {toBn(absent)}
          </span>
        )}
        {leave > 0 && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-warning-subtle border border-warning/40 text-warning text-xs font-bold">
            ছুটি {toBn(leave)}
          </span>
        )}
      </div>
    </div>
  );
}
