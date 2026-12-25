import { toBn } from "../../lib/numerals";
import {
  getOverallPhaseAvg,
  type FlnPhaseAverages,
} from "../../lib/reportCard";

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
 * Compact 3-phase FLN progress summary card with sovereign emerald-and-gold pill badge.
 */
export function ReportFlnProgressGrid({
  flnPhaseAvgs,
}: ReportFlnProgressGridProps) {
  return (
    <div className="rc-fln-progress mt-2.5 border border-bd-green-800/35 rounded-lg px-3 pb-2.5 pt-2 bg-emerald-50/35">
      <div className="text-center mb-1.5">
        <span className="inline-flex items-center justify-center gap-1.5 px-4 py-0.5 rounded-full bg-gradient-to-r from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white border border-amber-400/60 font-heading font-bold text-xs shadow-2xs">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-amber-300"
          />
          <span>FLN অগ্রগতি সমাবেশ (৩ ফেজ)</span>
        </span>
      </div>
      <div className="rc-fln-phases space-y-1.5">
        {PHASES.map(({ phase, label, color }) => {
          const overall = getOverallPhaseAvg(flnPhaseAvgs, phase);
          const { bangla, math, english } = flnPhaseAvgs[phase];

          return (
            <div key={phase} className="text-xs">
              <div className="flex items-center justify-between gap-2 font-bold text-gray-900">
                <span>
                  {label} —{" "}
                  <span className="tabular-nums">
                    {overall != null
                      ? `${toBn(overall.toFixed(1))}%`
                      : "ডেটা নেই"}
                  </span>
                </span>
              </div>
              {overall != null && (
                <div className="rc-fln-bar h-2 w-full bg-gray-200/80 rounded-full overflow-hidden my-0.5">
                  <div
                    className={`h-full rounded-full ${color}`}
                    style={{
                      width: `${Math.min(100, Math.max(0, overall))}%`,
                    }}
                  />
                </div>
              )}
              <div className="rc-fln-stats flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-700 font-semibold tabular-nums">
                <span>
                  বাংলা: {bangla != null ? `${toBn(bangla.toFixed(1))}%` : "—"}
                </span>
                <span>|</span>
                <span>
                  গণিত: {math != null ? `${toBn(math.toFixed(1))}%` : "—"}
                </span>
                <span>|</span>
                <span>
                  ইংরেজি:{" "}
                  {english != null ? `${toBn(english.toFixed(1))}%` : "—"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
