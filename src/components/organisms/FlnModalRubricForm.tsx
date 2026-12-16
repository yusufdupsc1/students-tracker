import type { FormEvent } from "react";
import {
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSkillDef,
  type FLNSubject,
} from "../../lib/flnSkills";
import { validateMarkInput } from "../../lib/marksEntry";
import { toBn } from "../../lib/numerals";
import { Button, CheckIcon } from "../atoms";

const FLN_SUBJECTS: FLNSubject[] = ["bangla", "math", "english"];
const FLN_PHASES: FLNPhase[] = ["baseline", "midline", "endline"];

export interface FlnModalRubricFormProps {
  readonly flnSubject: FLNSubject;
  readonly onSubjectChange: (s: FLNSubject) => void;
  readonly flnPhase: FLNPhase;
  readonly onPhaseChange: (p: FLNPhase) => void;
  readonly skills: readonly FLNSkillDef[];
  readonly rawRubric: Record<string, string>;
  readonly onSkillChange: (key: string, value: string) => void;
  readonly saving: boolean;
  readonly onSubmit: (e: FormEvent) => void;
  readonly onClose: () => void;
}

/**
 * 10-skill FLN rubric form inside FLNMarkEntryModal.
 */
export function FlnModalRubricForm({
  flnSubject,
  onSubjectChange,
  flnPhase,
  onPhaseChange,
  skills,
  rawRubric,
  onSkillChange,
  saving,
  onSubmit,
  onClose,
}: FlnModalRubricFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-text-secondary">
            বিষয়:
          </span>
          {FLN_SUBJECTS.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => onSubjectChange(subj)}
              className={`px-2.5 py-1 min-h-[44px] rounded-lg text-xs font-semibold ${
                flnSubject === subj
                  ? "bg-bd-green-800 text-white"
                  : "border border-border bg-surface text-text-secondary"
              }`}
            >
              {SUBJECT_LABELS[subj]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-text-secondary">
            পর্যায়:
          </span>
          {FLN_PHASES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onPhaseChange(p)}
              className={`px-2.5 py-1 min-h-[44px] rounded-lg text-xs font-semibold ${
                flnPhase === p
                  ? "bg-bd-green-800 text-white"
                  : "border border-border bg-surface text-text-secondary"
              }`}
            >
              {PHASE_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {skills.map((sk) => {
          const val = rawRubric[sk.key] ?? "";
          const validation =
            val.trim() === ""
              ? { isValid: true, isError: false }
              : validateMarkInput(val, sk.maxScore, false);
          return (
            <div
              key={sk.key}
              className="rounded-xl border border-border bg-surface-raised p-2.5"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor={`cockpit-fln-${sk.key}`}
                  className="text-xs font-bold text-text-primary"
                >
                  {sk.label}
                </label>
                <span className="text-micro font-semibold text-text-secondary shrink-0">
                  পূর্ণমান: {toBn(sk.maxScore)}
                </span>
              </div>
              <input
                id={`cockpit-fln-${sk.key}`}
                type="text"
                inputMode="decimal"
                value={val}
                onChange={(e) => onSkillChange(sk.key, e.target.value)}
                placeholder={`০ – ${toBn(sk.maxScore)}`}
                aria-label={sk.label}
                aria-invalid={validation.isError}
                className={`w-full rounded-lg border px-2.5 py-1.5 min-h-[44px] text-sm bg-surface text-text-primary focus:outline-none ${
                  validation.isError
                    ? "border-danger bg-danger-subtle"
                    : "border-border focus:border-accent"
                }`}
              />
              {validation.isError && validation.message && (
                <p
                  role="alert"
                  className="mt-1 text-xs text-danger font-medium"
                >
                  {validation.message}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
        <Button variant="secondary" size="sm" onClick={onClose}>
          বাতিল
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          <CheckIcon size={16} className="text-white" />
          <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
        </Button>
      </div>
    </form>
  );
}
