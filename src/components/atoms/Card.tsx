import type { HTMLAttributes, ReactNode } from "react";

export type CardTone = "default" | "accent" | "danger" | "subtle";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly tone?: CardTone | undefined;
  readonly padding?: "sm" | "md" | "lg" | undefined;
  readonly children: ReactNode;
}

const TONE_MAP: Record<CardTone, string> = {
  default: "bg-surface border-border",
  accent: "bg-surface border-bd-green-200 dark:border-emerald-900/60",
  danger: "bg-surface border-bd-red-200 dark:border-rose-900/50",
  subtle: "bg-surface-raised border-border-hairline",
};

const PAD_MAP: Record<"sm" | "md" | "lg", string> = {
  sm: "p-3 sm:p-4",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
};

/**
 * Surface container atom parameterized purely by design tokens.
 */
export function Card({
  tone = "default",
  padding = "md",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`rounded-2xl border shadow-xs ${TONE_MAP[tone]} ${PAD_MAP[padding]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
