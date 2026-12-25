import { Link } from "react-router-dom";
import {
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  SkillGapIcon,
  SlidersIcon,
} from "../atoms";

export interface SkillGapFilterBarProps {
  readonly subject: FLNSubject;
  readonly onSubjectChange?: ((s: FLNSubject) => void) | undefined;
  readonly phase: FLNPhase;
  readonly onPhaseChange?: ((p: FLNPhase) => void) | undefined;
  readonly cutoff: number;
  readonly onCutoffChange: (cutoff: number) => void;
  readonly showFullPageLink: boolean;
  readonly overallAttendancePct: number | null;
  readonly recordedToday: number;
  readonly presentToday: number;
  readonly totalToday: number;
  readonly totalEvaluatedEntries: number;
}

/**
 * Filter header, cutoff slider, and risk-band legend for SkillGapHeatmapSection.
 */
export function SkillGapFilterBar({
  subject,
  onSubjectChange,
  phase,
  onPhaseChange,
  cutoff,
  onCutoffChange,
  showFullPageLink,
  overallAttendancePct,
  recordedToday,
  presentToday,
  totalToday,
  totalEvaluatedEntries,
}: SkillGapFilterBarProps) {
  return (
    <>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-danger-subtle border border-danger/30 text-danger text-xs font-semibold mb-1.5 max-w-full">
            <SkillGapIcon size={13} className="shrink-0" />
            <span className="truncate">লাইভ FLN স্কিল-গ্যাপ হিটম্যাপ</span>
          </div>
          <h3 className="font-heading font-bold text-base sm:text-lg text-text-primary leading-snug break-words">
            দক্ষতাভিত্তিক ঝুঁকি ও অর্জনের হিটম্যাপ ({SUBJECT_LABELS[subject]} •{" "}
            {PHASE_LABELS[phase]})
          </h3>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5 leading-relaxed break-words">
            উপরের FLN এন্ট্রি থেকে সরাসরি গণনাকৃত — কোন দক্ষতায় কত% শিক্ষার্থী{" "}
            {toBn(cutoff)}%-এর নিচে রয়েছে।
          </p>
        </div>

        <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto lg:justify-end">
          {onSubjectChange && (
            <div className="flex flex-wrap items-stretch rounded-lg bg-surface-raised p-1 border border-border text-xs gap-1 flex-1 basis-[210px] lg:flex-initial max-w-full">
              {(["bangla", "math", "english"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSubjectChange(s)}
                  className={`flex-1 min-w-fit px-2.5 py-1.5 min-h-[44px] rounded-md font-semibold transition-all text-center whitespace-nowrap ${
                    subject === s
                      ? "bg-surface text-accent shadow-xs"
                      : "text-text-secondary"
                  }`}
                >
                  {SUBJECT_LABELS[s]}
                </button>
              ))}
            </div>
          )}

          {onPhaseChange && (
            <div className="flex flex-wrap items-stretch rounded-lg bg-surface-raised p-1 border border-border text-xs gap-1 flex-1 basis-[220px] lg:flex-initial max-w-full">
              {(["baseline", "midline", "endline"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPhaseChange(p)}
                  className={`flex-1 min-w-fit px-2.5 py-1.5 min-h-[44px] rounded-md font-semibold transition-all text-center whitespace-nowrap ${
                    phase === p
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-text-secondary"
                  }`}
                >
                  {PHASE_LABELS[p]}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 basis-[190px] lg:flex-initial max-w-full inline-flex items-center justify-between gap-2 bg-surface-raised px-3 py-1.5 min-h-[44px] rounded-lg border border-border">
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <SlidersIcon size={13} className="text-text-tertiary shrink-0" />
              <label className="text-xs font-medium text-text-secondary whitespace-nowrap">
                কাটঅফ: <b className="tabular-nums">{toBn(cutoff)}%</b>
              </label>
            </div>
            <input
              type="range"
              min={20}
              max={60}
              step={5}
              value={cutoff}
              onChange={(e) => onCutoffChange(Number(e.target.value))}
              aria-label="হিটম্যাপ কাটঅফ শতাংশ"
              className="flex-1 min-w-[70px] max-w-[120px] accent-bd-green-800 cursor-pointer min-h-[44px]"
            />
          </div>

          {showFullPageLink && (
            <Link
              to={`/app/skill-gap?subject=${subject}&phase=${phase}`}
              className="flex-1 basis-[175px] lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1 px-3.5 py-2 min-h-[44px] rounded-lg text-xs font-semibold border border-border bg-surface text-text-primary hover:bg-surface-raised transition-colors whitespace-nowrap"
            >
              <span>পূর্ণ হিটম্যাপ ও প্রিন্ট →</span>
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs font-medium text-text-secondary">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-semibold text-text-primary">ব্যান্ড:</span>
          <span className="inline-flex items-center gap-1">
            <CheckCircleIcon size={13} className="text-success shrink-0" />{" "}
            নিরাপদ (&lt;২০% ঝুঁকি)
          </span>
          <span className="inline-flex items-center gap-1">
            <ClockIcon size={13} className="text-warning shrink-0" /> সতর্কতা
            (২০%–৪৯%)
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertCircleIcon size={13} className="text-danger shrink-0" /> জরুরি
            রিমিডিয়াল (≥৫০%)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-text-primary tabular-nums">
          {overallAttendancePct != null && (
            <span className="px-2.5 py-0.5 rounded-full bg-success-subtle border border-success/30 text-success">
              গড় উপস্থিতি: {toBn(overallAttendancePct)}%
              {recordedToday > 0
                ? ` (আজ ${toBn(presentToday)}/${toBn(totalToday)})`
                : ""}
            </span>
          )}
          <span>মোট মূল্যায়িত এন্ট্রি: {toBn(totalEvaluatedEntries)}টি</span>
        </div>
      </div>
    </>
  );
}
