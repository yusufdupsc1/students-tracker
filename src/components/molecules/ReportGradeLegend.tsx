import { NCTB_2026_GRADE_BANDS } from "../../lib/assessmentSplit";
import { toBn } from "../../lib/numerals";
import type { GradingScaleRow } from "../../types";

export interface ReportGradeLegendProps {
  readonly scale: readonly GradingScaleRow[];
}

/**
 * Official NCTB 2026 Primary Grading Scale (A/B/C/D) & Promotion Criteria legend.
 */
export function ReportGradeLegend({ scale: _scale }: ReportGradeLegendProps) {
  return (
    <div className="rc-grade-legend mt-2 border border-bd-green-800/35 rounded-lg px-3 py-1.5 bg-emerald-50/45 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-0.5">
        <span className="font-heading font-extrabold text-bd-green-950">
          এনসিটিবি ২০২৬ গ্রেডিং স্কেল ও শিখন অর্জন:
        </span>
        <span className="text-micro font-bold text-bd-green-900">
          উত্তীর্ণের শর্ত: পাশ ৪০% (বিশেষ চাহিদা ৩৩%) • উপস্থিতি ≥ ৮৫%
        </span>
      </div>
      <div className="rc-scale-grid flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-800 font-semibold tabular-nums">
        {NCTB_2026_GRADE_BANDS.map((band, idx) => (
          <span
            key={band.grade}
            className="inline-flex items-center gap-1 whitespace-nowrap"
          >
            {idx > 0 && <span className="text-bd-green-700/45 mr-1">|</span>}
            <b
              className={
                band.grade === "D" ? "text-bd-red-700" : "text-bd-green-950"
              }
            >
              {toBn(band.minPercent)}–{toBn(band.maxPercent)}%:
            </b>{" "}
            <span>
              {band.grade} ({band.labelBn})
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
