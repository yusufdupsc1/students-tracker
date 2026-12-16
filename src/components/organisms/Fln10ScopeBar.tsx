import type { FLNPhase, FLNSubject } from "../../lib/flnSkills";
import type { ClassConfig } from "../../types";
import { CheckCircleIcon, ClockIcon, XCircleIcon } from "../atoms";

const SUBJECT_TABS: { id: FLNSubject; label: string }[] = [
  { id: "bangla", label: "বাংলা (১০ দক্ষতা)" },
  { id: "math", label: "গণিত (১০ দক্ষতা)" },
  { id: "english", label: "ইংরেজি (১০ দক্ষতা)" },
];

const PHASES: { id: FLNPhase; label: string }[] = [
  { id: "baseline", label: "বেইজলাইন" },
  { id: "midline", label: "মিডলাইন" },
  { id: "endline", label: "এন্ডলাইন" },
];

export interface Fln10ScopeBarProps {
  readonly classId: number | null;
  readonly onClassChange: (id: number) => void;
  readonly classes: readonly ClassConfig[];
  readonly subject: FLNSubject;
  readonly onSubjectChange: (s: FLNSubject) => void;
  readonly phase: FLNPhase;
  readonly onPhaseChange: (p: FLNPhase) => void;
  readonly saving: boolean;
  readonly saveError: string | null;
  readonly justSaved: boolean;
  readonly onFlush: () => void;
}

/**
 * Class, subject, and phase switcher bar with save telemetry pills for Fln10Toolbar.
 */
export function Fln10ScopeBar({
  classId,
  onClassChange,
  classes,
  subject,
  onSubjectChange,
  phase,
  onPhaseChange,
  saving,
  saveError,
  justSaved,
  onFlush,
}: Fln10ScopeBarProps) {
  return (
    <div className="mt-4 flex flex-wrap items-stretch gap-2.5">
      <label className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 min-h-[44px] flex-1 basis-[140px] min-w-0 lg:flex-initial max-w-full">
        <span className="text-xs font-semibold text-text-secondary whitespace-nowrap">
          শ্রেণি:
        </span>
        <select
          aria-label="FLN এন্ট্রির শ্রেণি নির্বাচন"
          value={classId ?? ""}
          onChange={(e) => {
            if (e.target.value) {
              onFlush();
              onClassChange(Number(e.target.value));
            }
          }}
          className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-text-primary focus:outline-none cursor-pointer min-h-[44px]"
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <div
        className="flex flex-wrap items-stretch rounded-lg bg-surface-raised p-1 border border-border flex-[2] basis-[360px] min-w-0 max-w-full lg:flex-initial gap-1"
        role="group"
        aria-label="FLN বিষয় নির্বাচন"
      >
        {SUBJECT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              onFlush();
              onSubjectChange(t.id);
            }}
            className={`flex-1 min-w-fit px-2.5 sm:px-3 py-1.5 min-h-[44px] rounded-md text-xs font-semibold transition-all text-center whitespace-nowrap ${
              subject === t.id
                ? "bg-bd-green-800 text-white shadow-xs"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        className="flex flex-wrap items-stretch rounded-lg bg-surface-raised p-1 border border-border flex-1 basis-[230px] min-w-0 max-w-full lg:flex-initial gap-1"
        role="group"
        aria-label="FLN পর্যায় নির্বাচন"
      >
        {PHASES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              onFlush();
              onPhaseChange(p.id);
            }}
            className={`flex-1 min-w-fit px-2.5 sm:px-3 py-1.5 min-h-[44px] rounded-md text-xs font-semibold transition-all text-center whitespace-nowrap ${
              phase === p.id
                ? "bg-surface text-accent shadow-xs"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {saving && (
        <span
          role="status"
          className="inline-flex items-center justify-center gap-1 text-xs font-bold text-info bg-info-subtle border border-info/30 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
        >
          <ClockIcon size={13} /> <span>সংরক্ষণ হচ্ছে…</span>
        </span>
      )}
      {!saving && saveError && (
        <span
          role="alert"
          className="inline-flex items-center justify-center gap-1 text-xs font-bold text-danger bg-danger-subtle border border-danger/30 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
        >
          <XCircleIcon size={13} /> <span>ত্রুটি: {saveError}</span>
        </span>
      )}
      {!saving && !saveError && justSaved && (
        <span
          role="status"
          className="inline-flex items-center justify-center gap-1 text-xs font-bold text-success bg-success-subtle border border-success/30 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
        >
          <CheckCircleIcon size={13} /> <span>সংরক্ষিত ও সিঙ্ক হয়েছে</span>
        </span>
      )}
    </div>
  );
}
