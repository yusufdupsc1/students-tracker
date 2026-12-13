import {
  getOverallPhaseAvg,
  type FlnPhaseAverages,
} from "../../lib/reportCard";
import { SparklesIcon } from "../atoms/Icons";

export interface ReportFlnProgressGridProps {
  readonly flnPhaseAvgs: FlnPhaseAverages;
}

const PHASES = [
  {
    phase: "baseline" as const,
    label: "বেইজলাইন (১ম পর্যায়)",
    color: "bg-blue-600",
  },
  {
    phase: "midline" as const,
    label: "মিডলাইন (২য় পর্যায়)",
    color: "bg-amber-500",
  },
  {
    phase: "endline" as const,
    label: "এন্ডলাইন (৩য় পর্যায়)",
    color: "bg-emerald-600",
  },
];

/**
 * Pure presentation 3-phase FLN progress summary molecule for the report card.
 */
export function ReportFlnProgressGrid({
  flnPhaseAvgs,
}: ReportFlnProgressGridProps) {
  return (
    <div className="rc-fln-progress mt-3 border border-bd-green-200 rounded-xl p-3 bg-bd-green-50/30">
      <div className="font-heading font-extrabold text-bd-green-950 flex items-center gap-1.5 mb-2 text-sm sm:text-base">
        <SparklesIcon
          size={14}
          className="w-3.5 h-3.5 text-amber-600 shrink-0"
        />
        <span>FLN অগ্রগতি সমাবেশ (৩ ফেজ)</span>
      </div>
      <div className="rc-fln-phases space-y-2">
        {PHASES.map(({ phase, label, color }) => {
          const overall = getOverallPhaseAvg(flnPhaseAvgs, phase);
          const { bangla, math, english } = flnPhaseAvgs[phase];
          const pctTone =
            overall == null
              ? "text-slate-600"
              : overall >= 60
                ? "text-emerald-700"
                : overall >= 40
                  ? "text-amber-700"
                  : "text-rose-700";

          return (
            <div
              key={phase}
              className="bg-white p-2 rounded-lg border border-bd-green-100"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-slate-800 text-xs sm:text-sm">
                  {label}
                </span>
                <span
                  className={`text-xs sm:text-sm font-extrabold ${pctTone}`}
                >
                  {overall != null ? `${overall.toFixed(1)}%` : "ডেটা নেই"}
                </span>
              </div>
              <div className="rc-fln-bar h-2.5 w-full bg-gray-100 rounded-full overflow-hidden border border-gray-200">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${color}`}
                  style={{
                    width: `${Math.min(100, Math.max(0, overall ?? 0))}%`,
                  }}
                />
              </div>
              <div className="rc-fln-stats mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
                <span>
                  বাংলা: {bangla != null ? `${bangla.toFixed(1)}%` : "—"}
                </span>
                <span>গণিত: {math != null ? `${math.toFixed(1)}%` : "—"}</span>
                <span>
                  English: {english != null ? `${english.toFixed(1)}%` : "—"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
