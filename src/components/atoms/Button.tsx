import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant =
  "primary" | "secondary" | "danger" | "ghost" | "outline";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant | undefined;
  readonly size?: ButtonSize | undefined;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-bd-green-800 hover:bg-bd-green-900 text-white shadow-xs focus-visible:ring-accent",
  secondary:
    "bg-surface-raised hover:bg-bg-tertiary text-text-primary border border-border focus-visible:ring-accent",
  danger:
    "bg-danger hover:opacity-90 text-white shadow-xs focus-visible:ring-danger",
  ghost:
    "bg-transparent hover:bg-bg-secondary text-text-secondary hover:text-text-primary focus-visible:ring-accent",
  outline:
    "bg-surface border border-border hover:border-border-hover text-text-primary focus-visible:ring-accent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3 py-2 text-xs min-h-[44px]",
  md: "px-4 py-2.5 text-sm min-h-[44px]",
  lg: "px-5 py-3 text-base min-h-[48px]",
};

/**
 * Core interactive Button atom anchored to CSS tokens and 44px minimum touch target.
 */
export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-heading font-semibold transition-all duration-fast active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
