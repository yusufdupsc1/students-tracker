import { toBn } from "../../lib/numerals";
import type { GradingScaleRow } from "../../types";

export interface ReportGradeLegendProps {
  readonly scale: readonly GradingScaleRow[];
}

/**
 * Compact single-strip grading scale reference legend matching the official report card layout.
 */
export function ReportGradeLegend({ scale }: ReportGradeLegendProps) {
  const sorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);

  return (
    <div className="rc-grade-legend mt-2 border border-bd-green-700/40 rounded-lg px-3 py-1.5 bg-bd-green-50/40 text-xs">
      <div className="font-heading font-extrabold text-bd-green-950 mb-0.5">
        গ্রেডিং স্কেল নির্দেশিকা (Grading Scale):
      </div>
      <div className="rc-scale-grid flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-800 font-semibold tabular-nums">
        {sorted.map((row, idx) => {
          const prev = idx > 0 ? sorted[idx - 1] : undefined;
          const upper = prev ? prev.minPercent - 1 : 100;
          const rangeLabel =
            row.minPercent === 0 && upper < 100
              ? `০-${upper}%`
              : `${row.minPercent}-${upper}%`;
          return (
            <span
              key={`${row.grade}-${row.minPercent}`}
              className="inline-flex items-center gap-1"
            >
              {idx > 0 && <span className="text-bd-green-700/50 mr-1">|</span>}
              <span>
                <b
                  className={
                    row.grade === "F" ? "text-bd-red-700" : "text-bd-green-950"
                  }
                >
                  {rangeLabel}:
                </b>{" "}
                {row.grade} ({toBn(row.gpa.toFixed(2))})
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
