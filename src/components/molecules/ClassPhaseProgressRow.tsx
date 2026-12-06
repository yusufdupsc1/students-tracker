import { toBn } from "../../lib/numerals";

export interface ClassPhaseProgressRowProps {
  readonly id: number;
  readonly name: string;
  readonly total: number;
  readonly baseline: number;
  readonly midline: number;
  readonly endline: number;
  readonly selected: boolean;
  readonly onSelect: (classId: number) => void;
}

/**
 * Clickable class phase progress row molecule meeting >= 44px touch target guidelines.
 */
export function ClassPhaseProgressRow({
  id,
  name,
  total,
  baseline,
  midline,
  endline,
  selected,
  onSelect,
}: ClassPhaseProgressRowProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className={`w-full min-h-[44px] text-left flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 rounded-xl border px-3.5 sm:px-4 py-3 transition-all ${
        selected
          ? "border-bd-green-500 bg-accent-subtle/50 shadow-xs"
          : "border-border bg-surface-raised hover:bg-bg-secondary"
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-7 h-7 rounded-lg bg-bd-green-800 text-white text-caption font-bold flex items-center justify-center shrink-0">
          {toBn(id)}
        </span>
        <div className="min-w-0">
          <div className="text-body-sm font-bold text-text-primary truncate">
            {name} শ্রেণি
          </div>
          <div className="text-caption text-text-secondary">
            মোট {toBn(total)} জন শিক্ষার্থী
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 xl:inline-flex items-stretch gap-1.5 sm:gap-2 w-full xl:w-auto text-micro sm:text-caption font-semibold tabular-nums">
        <span className="px-2 py-1.5 rounded-md bg-surface border border-border text-text-primary flex items-center justify-center text-center leading-snug">
          বেইজলাইন {toBn(baseline)}/{toBn(total)}
        </span>
        <span className="px-2 py-1.5 rounded-md bg-surface border border-border text-text-primary flex items-center justify-center text-center leading-snug">
          মিডলাইন {toBn(midline)}/{toBn(total)}
        </span>
        <span className="px-2 py-1.5 rounded-md bg-surface border border-border text-text-primary flex items-center justify-center text-center leading-snug">
          এন্ডলাইন {toBn(endline)}/{toBn(total)}
        </span>
      </div>
    </button>
  );
}
