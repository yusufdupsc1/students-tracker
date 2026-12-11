import type { FLNSkillDef } from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import { FilterIcon, SearchIcon } from "../atoms";

export interface Fln10SkillChipsBarProps {
  readonly allSkills: readonly FLNSkillDef[];
  readonly activeSkills: readonly FLNSkillDef[];
  readonly onToggleSkill: (skillKey: string) => void;
  readonly onSelectAllSkills: () => void;
  readonly studentQuery: string;
  readonly onStudentQueryChange: (q: string) => void;
  readonly showIncompleteOnly: boolean;
  readonly onShowIncompleteOnlyChange: (v: boolean) => void;
}

/**
 * 10-skill selection chips + search/incomplete-only filter bar for FLN10SkillEntryPanel.
 */
export function Fln10SkillChipsBar({
  allSkills,
  activeSkills,
  onToggleSkill,
  onSelectAllSkills,
  studentQuery,
  onStudentQueryChange,
  showIncompleteOnly,
  onShowIncompleteOnlyChange,
}: Fln10SkillChipsBarProps) {
  return (
    <>
      <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-border-hairline bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <span className="text-xs font-bold text-text-secondary">
            নির্বাচিত ১০টি দক্ষতা ({toBn(activeSkills.length)}/১০ সক্রিয়):
          </span>
          {activeSkills.length < allSkills.length && (
            <button
              type="button"
              onClick={onSelectAllSkills}
              className="text-xs font-semibold text-accent hover:underline min-h-[44px]"
            >
              সব ১০টি দক্ষতা দেখান
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
          {allSkills.map((sk, idx) => {
            const isSelected = activeSkills.some((a) => a.key === sk.key);
            return (
              <button
                key={sk.key}
                type="button"
                onClick={() => onToggleSkill(sk.key)}
                aria-pressed={isSelected}
                className={`w-full min-h-[44px] text-left px-2.5 py-2 rounded-lg text-xs border transition-all flex items-start justify-between gap-1.5 min-w-0 ${
                  isSelected
                    ? "bg-success-subtle border-success/40 text-success font-semibold"
                    : "bg-surface-raised border-border text-text-secondary hover:bg-bg-secondary font-medium"
                }`}
              >
                <span className="leading-snug break-words min-w-0">
                  {toBn(idx + 1)}. {sk.label}
                </span>
                <span className="shrink-0 text-micro font-bold px-1.5 py-0.5 rounded tabular-nums bg-surface">
                  /{toBn(sk.maxScore)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 sm:px-5 py-3 border-t border-b border-border flex flex-wrap items-stretch justify-between gap-2.5 bg-surface-raised">
        <div className="relative flex-1 min-w-[200px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary">
            <SearchIcon size={14} />
          </span>
          <input
            type="text"
            value={studentQuery}
            onChange={(e) => onStudentQueryChange(e.target.value)}
            placeholder="শিক্ষার্থীর নাম বা রোল খুঁজুন…"
            aria-label="FLN এন্ট্রি শিক্ষার্থী খুঁজুন"
            className="w-full min-h-[44px] rounded-lg border border-border bg-surface pl-9 pr-3 py-1.5 text-xs sm:text-sm text-text-primary focus:border-accent focus:outline-none"
          />
        </div>
        <label className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-2 px-3 py-1.5 min-h-[44px] rounded-lg border border-border bg-surface text-xs font-semibold text-text-primary cursor-pointer whitespace-nowrap">
          <FilterIcon size={13} className="shrink-0" />
          <input
            type="checkbox"
            checked={showIncompleteOnly}
            onChange={(e) => onShowIncompleteOnlyChange(e.target.checked)}
            className="w-4 h-4 accent-bd-green-700"
          />
          <span>অসম্পূর্ণ শিক্ষার্থী</span>
        </label>
      </div>
    </>
  );
}
