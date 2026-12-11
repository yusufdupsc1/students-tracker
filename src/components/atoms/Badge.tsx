import type { ReactNode } from "react";
import { CheckIcon } from "./icons/AcademicIcons";
import { AwardIcon, TrophyIcon } from "./icons/StatusIcons";

export type BadgeTone =
  "neutral" | "accent" | "success" | "warning" | "danger" | "info";

export interface BadgeProps {
  readonly tone?: BadgeTone | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-bg-secondary text-text-secondary border-border",
  accent:
    "bg-accent-subtle text-bd-green-900 dark:text-emerald-200 border-bd-green-300 dark:border-emerald-700",
  success:
    "bg-success-subtle text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700",
  warning:
    "bg-warning-subtle text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-700",
  danger:
    "bg-danger-subtle text-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-800",
  info: "bg-info-subtle text-sky-950 dark:text-sky-200 border-sky-300 dark:border-sky-800",
};

/**
 * Semantic status pill atom using design tokens across light & dark themes.
 */
export function Badge({
  tone = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-caption font-semibold border ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export interface AchievementBadgeProps {
  readonly grade: string;
  readonly gpa: number;
}

/**
 * Academic performance achievement badge used on report cards and summaries.
 */
export function AchievementBadge({ grade, gpa }: AchievementBadgeProps) {
  if (grade === "A+" || gpa >= 5) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-600 text-white font-heading font-bold text-overline shadow-xs border border-amber-300 print:bg-amber-100 print:text-amber-950 print:border-amber-600">
        <TrophyIcon
          size={13}
          className="w-3.5 h-3.5 text-white print:text-amber-900 shrink-0"
        />
        <span className="print:text-amber-950">অসাধারণ (Top Performer)</span>
      </div>
    );
  }
  if (grade === "A" || gpa >= 4) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-info text-white font-heading font-bold text-overline shadow-xs border border-blue-300 print:bg-blue-100 print:text-blue-950 print:border-blue-600">
        <AwardIcon
          size={12}
          className="w-3 h-3 text-white print:text-blue-900 shrink-0"
        />
        <span className="print:text-blue-950">চমৎকার (Excellent)</span>
      </div>
    );
  }
  if (grade === "B" || gpa >= 3) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-bd-green-700 text-white font-heading font-bold text-overline shadow-xs border border-emerald-300 print:bg-emerald-100 print:text-emerald-950 print:border-emerald-600">
        <CheckIcon
          size={12}
          className="w-3 h-3 text-white print:text-emerald-900 shrink-0"
        />
        <span className="print:text-emerald-950">ভালো (Good)</span>
      </div>
    );
  }
  if (grade === "C" || grade === "D" || gpa >= 1) {
    return (
      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-600 text-white font-heading font-bold text-overline shadow-xs border border-amber-300 print:bg-amber-100 print:text-amber-950 print:border-amber-600">
        <span className="w-1.5 h-1.5 rounded-full bg-white print:bg-amber-800 shrink-0" />
        <span className="print:text-amber-950">সন্তোষজনক (Satisfactory)</span>
      </div>
    );
  }
  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-danger text-white font-heading font-bold text-overline shadow-xs border border-rose-300 print:bg-rose-100 print:text-rose-950 print:border-rose-600">
      <span className="w-1.5 h-1.5 rounded-full bg-white print:bg-rose-800 shrink-0" />
      <span className="print:text-rose-950">উন্নতি প্রয়োজন (Needs Care)</span>
    </div>
  );
}
