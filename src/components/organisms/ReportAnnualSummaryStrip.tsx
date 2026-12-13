import type { AnnualSummary } from "../../lib/calculations";
import { ProgressIcon } from "../atoms";

/**
 * Three-term weighted average progression strip for annual ReportCards.
 */
export function ReportAnnualSummaryStrip({
  annualSummary,
}: {
  readonly annualSummary: AnnualSummary;
}) {
  return (
    <div className="rc-annual-strip mt-2 p-2 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs">
      <div className="font-bold text-emerald-950 flex items-center gap-1 mb-1.5 text-xs">
        <ProgressIcon size={12} className="text-emerald-800 shrink-0" />
        <span>
          ৩ প্রান্তিক ফলাফল অগ্রগতি ও ওজনযুক্ত সমন্বয় (Term-wise Weighting):
        </span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 text-center print:grid-cols-4">
        {[
          { label: "১ম প্রান্তিক (৩৪%)", pct: annualSummary.term1Pct },
          { label: "২য় প্রান্তিক (৩৩%)", pct: annualSummary.term2Pct },
          { label: "৩য় প্রান্তিক (৩৩%)", pct: annualSummary.term3Pct },
        ].map((t) => (
          <div
            key={t.label}
            className="bg-white p-1.5 rounded border border-emerald-100"
          >
            <span className="text-slate-700 font-semibold block text-xs">
              {t.label}
            </span>
            <b className="text-gray-900 text-xs">
              {t.pct != null ? `${t.pct.toFixed(1)}%` : "—"}
            </b>
          </div>
        ))}
        <div className="bg-emerald-700 text-white p-1.5 rounded shadow-xs">
          <span className="text-emerald-100 block text-xs font-medium">
            সমন্বিত বার্ষিক গড়
          </span>
          <b className="text-white text-xs font-heading">
            {annualSummary.weightedAvgPct.toFixed(2)}%
          </b>
        </div>
      </div>
    </div>
  );
}
