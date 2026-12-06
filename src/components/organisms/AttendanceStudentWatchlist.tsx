import { Link } from "react-router-dom";
import type { AttendanceTrendSummary } from "../../lib/attendanceAnalytics";
import { toBn } from "../../lib/numerals";
import { AlertCircleIcon, CheckCircleIcon } from "../atoms";

export interface AttendanceStudentWatchlistProps {
  readonly summary: AttendanceTrendSummary;
}

/**
 * Top 5 regular students and irregular (<75%) attention watchlist organism.
 */
export function AttendanceStudentWatchlist({
  summary,
}: AttendanceStudentWatchlistProps) {
  return (
    <div className="lg:col-span-2 rounded-2xl border border-border bg-surface p-4 flex flex-col justify-between space-y-4">
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <h4 className="text-sm font-heading font-bold text-text-primary flex items-center gap-1.5">
            <CheckCircleIcon size={15} className="text-success" />
            <span>শীর্ষ নিয়মিত শিক্ষার্থী</span>
          </h4>
          <span className="text-micro font-semibold text-text-tertiary">
            সেরা ৫ জন
          </span>
        </div>
        {summary.topStudents.length === 0 ? (
          <p className="text-xs text-text-secondary leading-relaxed">
            উপস্থিতির তথ্য নেই
          </p>
        ) : (
          <div className="space-y-2">
            {summary.topStudents.map((st, idx) => (
              <Link
                key={st.id}
                to={`/app/report-card?classId=${st.classId}&studentId=${encodeURIComponent(st.id)}`}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface-raised hover:bg-accent-subtle border border-border-hairline transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-micro font-bold shrink-0 ${
                      idx === 0
                        ? "bg-amber-400 text-slate-950"
                        : "bg-success-subtle text-success"
                    }`}
                  >
                    {toBn(idx + 1)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-text-primary truncate">
                      {st.name}
                    </div>
                    <div className="text-micro text-text-secondary tabular-nums">
                      {st.className} • রোল {toBn(st.roll)}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-success-subtle text-success text-xs font-bold shrink-0 tabular-nums">
                  {toBn(st.attendance)}%
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {summary.needsAttentionStudents.length > 0 && (
        <div className="pt-3 border-t border-border-hairline">
          <div className="flex items-center gap-1.5 text-xs font-bold text-danger mb-2">
            <AlertCircleIcon size={13} />
            <span>অনিয়মিত উপস্থিতি সতর্কতা (&lt;৭৫%)</span>
          </div>
          <div className="space-y-1.5">
            {summary.needsAttentionStudents.map((st) => (
              <Link
                key={st.id}
                to={`/app/report-card?classId=${st.classId}&studentId=${encodeURIComponent(st.id)}`}
                className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-danger-subtle border border-danger/30 hover:opacity-90 transition-colors"
              >
                <span className="text-text-primary font-medium truncate">
                  {st.name} ({st.className}, রোল {toBn(st.roll)})
                </span>
                <span className="font-bold text-danger tabular-nums shrink-0 ml-2">
                  {toBn(st.attendance)}%
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
