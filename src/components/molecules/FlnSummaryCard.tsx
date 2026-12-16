import type { ReactNode } from "react";
import { Card, type CardTone } from "../atoms/Card";

export interface FlnSummaryCardProps {
  readonly label: string;
  readonly value: string;
  readonly subtitle: string;
  readonly tone?: CardTone | undefined;
  readonly valueClassName?: string | undefined;
  readonly labelClassName?: string | undefined;
  readonly footer?: ReactNode | undefined;
}

/**
 * KPI metric card molecule backed by Card atom & token typography.
 */
export function FlnSummaryCard({
  label,
  value,
  subtitle,
  tone = "default",
  valueClassName = "text-text-primary",
  labelClassName = "text-text-secondary",
  footer,
}: FlnSummaryCardProps) {
  return (
    <Card
      tone={tone}
      padding="md"
      className="flex flex-col justify-between gap-2"
    >
      <div>
        <p
          className={`text-caption font-semibold leading-relaxed ${labelClassName}`}
        >
          {label}
        </p>
        <p
          className={`mt-1.5 text-2xl font-heading font-extrabold tabular-nums ${valueClassName}`}
        >
          {value}
        </p>
        <p className="mt-1 text-caption text-text-secondary font-medium leading-relaxed">
          {subtitle}
        </p>
      </div>
      {footer}
    </Card>
  );
}
