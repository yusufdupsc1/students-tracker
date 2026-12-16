export interface EmptyIllustrationProps {
  readonly className?: string | undefined;
}

/**
 * Tokenized vector illustration atom (zero hardcoded hex values).
 */
export function EmptyIllustration({
  className = "w-32 h-32",
}: EmptyIllustrationProps) {
  return (
    <svg
      viewBox="0 0 200 160"
      className={`${className} mx-auto`}
      fill="none"
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect
        x="20"
        y="30"
        width="160"
        height="100"
        rx="16"
        fill="var(--color-illustration-card)"
        stroke="var(--color-illustration-border)"
        strokeWidth="1.5"
      />
      <rect
        x="30"
        y="45"
        width="40"
        height="6"
        rx="3"
        fill="var(--color-illustration-bar)"
      />
      <rect
        x="30"
        y="60"
        width="140"
        height="4"
        rx="2"
        fill="var(--color-illustration-line)"
      />
      <rect
        x="30"
        y="70"
        width="120"
        height="4"
        rx="2"
        fill="var(--color-illustration-line)"
      />
      <rect
        x="30"
        y="80"
        width="100"
        height="4"
        rx="2"
        fill="var(--color-illustration-line)"
      />
      <circle
        cx="150"
        cy="90"
        r="18"
        fill="var(--color-illustration-accent)"
        opacity="0.15"
      />
      <path
        d="M140 90 L148 98 L162 82"
        stroke="var(--color-illustration-check)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
