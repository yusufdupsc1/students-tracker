import type { ReactNode } from "react";
import { EmptyIllustration } from "../atoms/EmptyIllustration";

export { EmptyIllustration };

export interface EmptyStateProps {
  readonly icon?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly action?: ReactNode | undefined;
  readonly compact?: boolean | undefined;
}

/**
 * Empty state molecule composing icons/EmptyIllustration atom with design tokens.
 */
export function EmptyState({
  icon = "◈",
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`rounded-2xl border-2 border-dashed border-border bg-surface-raised text-center ${
        compact ? "p-6" : "p-8 md:p-12"
      }`}
    >
      <div className="w-14 h-14 rounded-2xl bg-surface border border-border shadow-sm flex items-center justify-center mx-auto mb-4 text-xl">
        {icon}
      </div>
      <h3 className="font-heading font-semibold text-text-primary">{title}</h3>
      {description && (
        <p className="text-body-sm text-text-secondary mt-2 max-w-md mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
