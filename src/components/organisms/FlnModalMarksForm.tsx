import type { FormEvent } from "react";
import { validateMarkInput } from "../../lib/marksEntry";
import { toBn } from "../../lib/numerals";
import type { SubjectSlot, TermKey } from "../../types";
import { Button, CheckIcon } from "../atoms";

const TERMS: { k: TermKey; label: string }[] = [
  { k: "term1", label: "১ম প্রান্তিক" },
  { k: "term2", label: "২য় প্রান্তিক" },
  { k: "term3", label: "৩য় প্রান্তিক" },
];

export interface FlnModalMarksFormProps {
  readonly term: TermKey;
  readonly onTermChange: (term: TermKey) => void;
  readonly activeSubjects: readonly SubjectSlot[];
  readonly rawMarks: Record<string, string>;
  readonly onMarkChange: (subjectName: string, value: string) => void;
  readonly saving: boolean;
  readonly onSubmit: (e: FormEvent) => void;
  readonly onClose: () => void;
}

/**
 * Subject-wise term marks form inside FLNMarkEntryModal.
 */
export function FlnModalMarksForm({
  term,
  onTermChange,
  activeSubjects,
  rawMarks,
  onMarkChange,
  saving,
  onSubmit,
  onClose,
}: FlnModalMarksFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-text-secondary">
          প্রান্তিক:
        </span>
        {TERMS.map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => onTermChange(t.k)}
            className={`px-3 py-1.5 min-h-[44px] rounded-lg text-xs font-semibold transition-all ${
              term === t.k
                ? "bg-bd-green-800 text-white shadow-xs"
                : "border border-border bg-surface text-text-secondary hover:bg-surface-raised"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeSubjects.length === 0 ? (
        <p className="text-sm text-text-secondary">
          এই শ্রেণিতে কোনো সক্রিয় বিষয় নেই।
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeSubjects.map((sub) => {
            const val = rawMarks[sub.name] ?? "";
            const validation =
              val.trim() === ""
                ? { isValid: true, isError: false }
                : validateMarkInput(val, sub.fullMarks, false);
            return (
              <div
                key={sub.name}
                className="rounded-xl border border-border bg-surface-raised p-3"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor={`cockpit-mark-${sub.name}`}
                    className="text-xs font-bold text-text-primary"
                  >
                    {sub.name}
                  </label>
                  <span className="text-xs font-semibold text-text-secondary bg-surface px-2 py-0.5 rounded border border-border">
                    পূর্ণমান: {toBn(sub.fullMarks)}
                  </span>
                </div>
                <input
                  id={`cockpit-mark-${sub.name}`}
                  type="text"
                  inputMode="decimal"
                  value={val}
                  onChange={(e) => onMarkChange(sub.name, e.target.value)}
                  placeholder={`০ – ${toBn(sub.fullMarks)}`}
                  aria-label={`${sub.name} নম্বর`}
                  aria-invalid={validation.isError}
                  className={`w-full rounded-lg border px-3 py-2 min-h-[44px] text-sm bg-surface text-text-primary focus:outline-none ${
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
      )}

      <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
        <Button variant="secondary" size="sm" onClick={onClose}>
          বাতিল
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={saving || activeSubjects.length === 0}
        >
          <CheckIcon size={16} className="text-white" />
          <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
        </Button>
      </div>
    </form>
  );
}
