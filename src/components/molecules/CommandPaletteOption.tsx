import type { ReactNode } from "react";

export interface CommandPaletteOptionProps {
  readonly id: string;
  readonly label: string;
  readonly desc?: string | undefined;
  readonly icon?: ReactNode | undefined;
  readonly active: boolean;
  readonly onSelect: () => void;
  readonly onHover: () => void;
}

/**
 * Selectable option item molecule for CommandPalette navigation & student lookup.
 */
export function CommandPaletteOption({
  id,
  label,
  desc,
  icon,
  active,
  onSelect,
  onHover,
}: CommandPaletteOptionProps) {
  if (!icon && !desc) {
    return (
      <button
        type="button"
        id={id}
        onClick={onSelect}
        onMouseEnter={onHover}
        role="option"
        aria-selected={active}
        className={`w-full text-left px-3 py-2 text-sm rounded-xl min-h-[44px] flex items-center ${
          active
            ? "bg-bd-green-800 text-white"
            : "text-text-secondary hover:bg-bg-secondary"
        }`}
      >
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      id={id}
      onClick={onSelect}
      onMouseEnter={onHover}
      role="option"
      aria-selected={active}
      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 min-h-[44px] ${
        active ? "bg-bd-green-800 text-white" : "hover:bg-bg-secondary"
      }`}
    >
      <span
        className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm shrink-0 ${
          active ? "bg-white/15" : "bg-bg-secondary"
        }`}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <div
          className={`text-sm font-medium ${active ? "text-white" : "text-text-primary"}`}
        >
          {label}
        </div>
        {desc && (
          <div
            className={`text-xs ${active ? "text-white/75" : "text-text-secondary"}`}
          >
            {desc}
          </div>
        )}
      </div>
    </button>
  );
}
