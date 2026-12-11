import { MoonIcon, SunIcon } from "./icons/ActionIcons";

export interface ThemeToggleButtonProps {
  readonly dark: boolean;
  readonly onToggle: () => void;
  readonly className?: string | undefined;
}

/**
 * Pure presentation light/dark theme toggle atom enforcing a 44px touch target.
 */
export function ThemeToggleButton({
  dark,
  onToggle,
  className = "",
}: ThemeToggleButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label="Toggle dark mode"
      title={dark ? "লাইট মোড" : "ডার্ক মোড"}
      className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-3 py-2 rounded-lg text-caption font-semibold border border-border bg-surface text-text-primary hover:bg-bg-secondary transition-all duration-fast active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <span className="inline-flex items-center gap-1.5">
        {dark ? (
          <>
            <SunIcon size={16} className="text-amber-500" />
            <span className="hidden sm:inline">লাইট</span>
          </>
        ) : (
          <>
            <MoonIcon size={16} className="text-text-secondary" />
            <span className="hidden sm:inline">ডার্ক</span>
          </>
        )}
      </span>
    </button>
  );
}
