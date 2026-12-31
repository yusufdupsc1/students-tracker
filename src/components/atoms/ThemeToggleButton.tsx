import { MoonIcon, SunIcon } from "./icons/ActionIcons";

export interface ThemeToggleButtonProps {
  readonly dark: boolean;
  readonly onToggle: () => void;
  readonly variant?: "default" | "hero" | undefined;
  readonly className?: string | undefined;
}

/**
 * Pure presentation light/dark theme toggle atom enforcing a 44px touch target.
 */
export function ThemeToggleButton({
  dark,
  onToggle,
  variant = "default",
  className = "",
}: ThemeToggleButtonProps) {
  const isHero = variant === "hero";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label="ডার্ক মোড পরিবর্তন করুন"
      title={dark ? "লাইট মোড" : "ডার্ক মোড"}
      className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-3 py-2 rounded-xl text-caption font-semibold border transition-transform duration-fast active:scale-95 focus:outline-none focus-visible:ring-2 ${isHero ? "border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:ring-white/70" : "border-border bg-surface text-text-primary hover:bg-bg-secondary focus-visible:ring-accent"} ${className}`}
    >
      <span className="inline-flex items-center gap-1.5">
        {dark ? (
          <>
            <SunIcon
              size={16}
              className={isHero ? "text-amber-300" : "text-amber-500"}
            />
            <span className="hidden sm:inline">লাইট</span>
          </>
        ) : (
          <>
            <MoonIcon
              size={16}
              className={isHero ? "text-emerald-100" : "text-text-secondary"}
            />
            <span className="hidden sm:inline">ডার্ক</span>
          </>
        )}
      </span>
    </button>
  );
}
