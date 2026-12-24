import { AppLogoMark } from "./AppLogoMark";

export { AppLogoMark };
export type { AppLogoMarkProps } from "./AppLogoMark";

export interface AppLogoProps {
  readonly size?: number | undefined;
  readonly theme?: "dark" | "light" | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly showSubtitle?: boolean | undefined;
  readonly className?: string | undefined;
  readonly onClick?: (() => void) | undefined;
}

/**
 * Brand lockup atom combining the Government Primary Education crest + bilingual Hind Siliguri title/subtitle.
 */
export function AppLogo({
  size = 40,
  theme = "light",
  title = "Students Management System",
  subtitle = "সরকারি প্রাথমিক শিক্ষা • ডিজিটাল পোর্টাল",
  showSubtitle = true,
  className = "",
  onClick,
}: AppLogoProps) {
  const isLightText = theme === "light";

  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`inline-flex items-center gap-3 select-none max-w-full min-w-0 ${onClick ? "cursor-pointer min-h-[44px]" : ""} ${className}`}
    >
      <AppLogoMark size={size} />
      <div className="min-w-0">
        <div
          className={`font-heading leading-tight truncate app-logo-title ${
            isLightText ? "text-white" : "text-text-primary"
          }`}
        >
          {title}
        </div>
        {showSubtitle && (
          <p
            className={`truncate app-logo-subtitle ${
              isLightText
                ? "text-emerald-200/90"
                : "text-bd-green-800 dark:text-emerald-300"
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
