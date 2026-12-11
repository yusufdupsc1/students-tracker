import { Link } from "react-router-dom";
import {
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSkillDef,
  type FLNSubject,
} from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import type { ClassConfig } from "../../types";
import { DataEntryIcon, SaveIcon } from "../atoms";
import { Fln10ScopeBar } from "./Fln10ScopeBar";
import { Fln10SkillChipsBar } from "./Fln10SkillChipsBar";

export interface Fln10ToolbarProps {
  readonly classId: number | null;
  readonly onClassChange: (id: number) => void;
  readonly subject: FLNSubject;
  readonly onSubjectChange: (s: FLNSubject) => void;
  readonly phase: FLNPhase;
  readonly onPhaseChange: (p: FLNPhase) => void;
  readonly classes: readonly ClassConfig[];
  readonly allSkills: readonly FLNSkillDef[];
  readonly activeSkills: readonly FLNSkillDef[];
  readonly onToggleSkill: (skillKey: string) => void;
  readonly onSelectAllSkills: () => void;
  readonly studentQuery: string;
  readonly onStudentQueryChange: (q: string) => void;
  readonly showIncompleteOnly: boolean;
  readonly onShowIncompleteOnlyChange: (v: boolean) => void;
  readonly enteredCellsCount: number;
  readonly totalExpectedCells: number;
  readonly saving: boolean;
  readonly justSaved: boolean;
  readonly saveError: string | null;
  readonly anyDirty: boolean;
  readonly onFlushAndSave: () => void;
  readonly onFlush: () => void;
}

/**
 * Header & scope selector bar for FLN10SkillEntryPanel.
 */
export function Fln10Toolbar(props: Fln10ToolbarProps) {
  const {
    classId,
    onClassChange,
    subject,
    onSubjectChange,
    phase,
    onPhaseChange,
    classes,
    enteredCellsCount,
    totalExpectedCells,
    saving,
    justSaved,
    saveError,
    anyDirty,
    onFlushAndSave,
    onFlush,
  } = props;

  const completionPct =
    totalExpectedCells > 0
      ? Math.round((enteredCellsCount / totalExpectedCells) * 100)
      : 0;

  return (
    <>
      <div className="p-4 sm:p-5 xl:p-6 bg-gradient-to-r from-emerald-50/70 via-white to-teal-50/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-success-subtle text-success text-xs font-bold mb-2 max-w-full">
              <DataEntryIcon size={14} className="shrink-0" />
              <span className="truncate">FLN ১০টি দক্ষতা সরাসরি ডেটা এন্ট্রি</span>
            </div>
            <h2 className="text-lg md:text-xl font-heading font-bold text-text-primary leading-snug break-words">
              নির্বাচিত ১০টি FLN দক্ষতার নম্বর এন্ট্রি ({SUBJECT_LABELS[subject]} •{" "}
              {PHASE_LABELS[phase]})
            </h2>
            <p className="text-xs sm:text-sm text-text-secondary mt-1 leading-relaxed break-words">
              এখানে এন্ট্রি করা নম্বর স্বয়ংক্রিয়ভাবে নিচের{" "}
              <b className="text-accent">স্কিল-গ্যাপ হিটম্যাপ</b> ও শিক্ষার্থীর{" "}
              <b className="text-accent">রিপোর্ট কার্ডে</b> তাৎক্ষণিক প্রতিফলিত হয়।
            </p>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto lg:shrink-0">
            <div className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center px-3 py-2 min-h-[44px] rounded-lg bg-info-subtle border border-info/30 text-xs font-bold text-info tabular-nums whitespace-nowrap">
              পূর্ণতা: {toBn(enteredCellsCount)}/{toBn(totalExpectedCells)} (
              {toBn(completionPct)}%)
            </div>
            <button
              type="button"
              onClick={onFlushAndSave}
              disabled={saving || !anyDirty}
              className={`flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                saving || !anyDirty
                  ? "bg-bg-secondary text-text-tertiary cursor-not-allowed"
                  : "bg-bd-green-800 hover:bg-bd-green-900 text-white shadow-sm"
              }`}
            >
              <SaveIcon size={14} className="shrink-0" />
              <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
            </button>
            <Link
              to={`/app/fln-entry?classId=${classId ?? ""}&subject=${subject}&phase=${phase}`}
              className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-lg text-xs font-semibold border border-border bg-surface text-text-primary hover:bg-surface-raised transition-colors whitespace-nowrap"
            >
              <span>পূর্ণ-স্ক্রিন এন্ট্রি ↗</span>
            </Link>
          </div>
        </div>

        <Fln10ScopeBar
          classId={classId}
          onClassChange={onClassChange}
          classes={classes}
          subject={subject}
          onSubjectChange={onSubjectChange}
          phase={phase}
          onPhaseChange={onPhaseChange}
          saving={saving}
          saveError={saveError}
          justSaved={justSaved}
          onFlush={onFlush}
        />
      </div>

      <Fln10SkillChipsBar
        allSkills={props.allSkills}
        activeSkills={props.activeSkills}
        onToggleSkill={props.onToggleSkill}
        onSelectAllSkills={props.onSelectAllSkills}
        studentQuery={props.studentQuery}
        onStudentQueryChange={props.onStudentQueryChange}
        showIncompleteOnly={props.showIncompleteOnly}
        onShowIncompleteOnlyChange={props.onShowIncompleteOnlyChange}
      />
    </>
  );
}
