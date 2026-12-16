import { useEffect, useState } from "react";
import { toBn } from "../../lib/numerals";

export interface LiveClockProps {
  readonly initialDate?: Date | undefined;
  readonly intervalMs?: number | undefined;
  readonly className?: string | undefined;
}

/**
 * Isolated leaf timer atom that ticks every second without re-rendering parents.
 */
export function LiveClock({
  initialDate,
  intervalMs = 1000,
  className = "",
}: LiveClockProps) {
  const [time, setTime] = useState<Date>(() => initialDate ?? new Date());

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  const timeStr = time.toLocaleTimeString("bn-BD", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return (
    <span
      className={`font-mono tabular-nums text-caption sm:text-body-sm font-bold text-text-primary ${className}`}
    >
      {toBn(timeStr)}
    </span>
  );
}
