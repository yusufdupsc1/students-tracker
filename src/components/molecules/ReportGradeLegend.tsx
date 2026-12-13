import type { GradingScaleRow } from "../../types";

export interface ReportGradeLegendProps {
  readonly scale: readonly GradingScaleRow[];
}

/**
 * Compact grading scale reference legend molecule shown on the printable report card.
 */
export function ReportGradeLegend({ scale }: ReportGradeLegendProps) {
  const sorted = [...scale].sort((a, b) => b.minPercent - a.minPercent);

  return (
    <div className="rc-grade-legend mt-2.5 border border-bd-green-200 rounded-lg p-2 bg-bd-green-50/40 text-xs">
      <div className="font-heading font-extrabold text-bd-green-950 mb-1">
        গ্রেডিং স্কেল নির্দেশিকা (Grading Scale):
      </div>
      <div className="rc-scale-grid grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1 print:grid-cols-7">
        {sorted.map((row, idx) => {
          const prev = idx > 0 ? sorted[idx - 1] : undefined;
          const upper = prev ? prev.minPercent - 1 : 100;
          const rangeLabel =
            row.minPercent === 0 && upper < 100
              ? `০-${upper}%`
              : `${row.minPercent}-${upper}%`;
          return (
            <div
              key={`${row.grade}-${row.minPercent}`}
              className="bg-white border border-bd-green-100 rounded px-1.5 py-0.5 text-center font-semibold text-slate-700"
            >
              <b
                className={
                  row.grade === "F" ? "text-bd-red-700" : "text-bd-green-900"
                }
              >
                {rangeLabel}:
              </b>{" "}
              {row.grade} ({row.gpa.toFixed(2)})
            </div>
          );
        })}
      </div>
    </div>
  );
}
