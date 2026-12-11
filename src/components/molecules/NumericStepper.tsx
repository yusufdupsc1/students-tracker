import { useEffect, useRef, useState } from "react";
import { reportError } from "../../lib/errorReporter";
import { parseLocalizedNumber, toBn } from "../../lib/numerals";
import { createRepeatPressController } from "../../lib/repeatPress";

export interface NumericStepperProps {
  readonly value: number | null;
  readonly onChange: (val: number | null) => void;
  readonly min?: number | undefined;
  readonly max: number;
  readonly step?: number | undefined;
  readonly largeStep?: number | undefined;
  readonly label?: string | undefined;
  readonly id?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly placeholder?: string | undefined;
  readonly className?: string | undefined;
}

function clampAndRound(val: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, val)) * 100) / 100;
}

function triggerHaptic(): void {
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    try {
      navigator.vibrate(10);
    } catch (err) {
      reportError(err, "NumericStepper.vibrate");
    }
  }
}

/**
 * Accessible one-thumb numeric stepper molecule supporting Bengali digits and hold-to-repeat.
 */
export function NumericStepper({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  largeStep = 5,
  label,
  id,
  disabled = false,
  placeholder = "—",
  className = "",
}: NumericStepperProps) {
  const [draftText, setDraftText] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const suppressNextClickRef = useRef(false);
  const repeatRef = useRef<ReturnType<
    typeof createRepeatPressController
  > | null>(null);

  useEffect(() => {
    return () => {
      repeatRef.current?.stop();
    };
  }, []);

  const applyDelta = (delta: number) => {
    const base = valueRef.current ?? min;
    const next = clampAndRound(base + delta, min, max);
    if (next !== valueRef.current) {
      triggerHaptic();
      setDraftText(null);
      onChange(next);
    }
  };

  const startHold = (delta: number) => {
    if (disabled) return;
    suppressNextClickRef.current = true;
    applyDelta(delta);
    repeatRef.current?.stop();
    const ctrl = createRepeatPressController(400, 100);
    repeatRef.current = ctrl;
    ctrl.start(() => applyDelta(delta));
  };

  const stopHold = () => {
    repeatRef.current?.stop();
  };

  const displayValue =
    draftText !== null ? draftText : value !== null ? toBn(value) : "";
  const atMin = value !== null && value <= min;
  const atMax = value !== null && value >= max;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      applyDelta(step);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      applyDelta(-step);
    } else if (e.key === "PageUp") {
      e.preventDefault();
      applyDelta(largeStep);
    } else if (e.key === "PageDown") {
      e.preventDefault();
      applyDelta(-largeStep);
    } else if (e.key === "Home") {
      e.preventDefault();
      setDraftText(null);
      onChange(min);
    } else if (e.key === "End") {
      e.preventDefault();
      setDraftText(null);
      onChange(max);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw.trim() === "") {
      setDraftText("");
      onChange(null);
      return;
    }
    setDraftText(raw);
    if (raw.endsWith(".") || raw.endsWith("।")) return;
    const parsed = parseLocalizedNumber(raw);
    if (parsed !== null) {
      const clamped = clampAndRound(parsed, min, max);
      onChange(clamped);
    }
  };

  return (
    <div
      className={`inline-flex items-center rounded-xl border border-border bg-surface overflow-hidden shadow-2xs ${disabled ? "opacity-50 pointer-events-none" : ""} ${className}`}
    >
      <button
        type="button"
        disabled={disabled || atMin}
        aria-label={label ? `${label} কমান` : "মান কমান"}
        onMouseDown={() => startHold(-step)}
        onMouseUp={stopHold}
        onMouseLeave={stopHold}
        onTouchStart={() => startHold(-step)}
        onTouchEnd={stopHold}
        onClick={() => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          applyDelta(-step);
        }}
        className="w-12 h-12 min-w-[44px] min-h-[44px] flex items-center justify-center text-lg font-bold text-text-primary bg-surface-raised hover:bg-bg-tertiary active:scale-95 border-r border-border disabled:opacity-40 disabled:cursor-not-allowed select-none transition-colors"
      >
        −
      </button>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-label={label ?? "নম্বর"}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value ?? undefined}
        disabled={disabled}
        placeholder={placeholder}
        value={displayValue}
        onChange={handleInputChange}
        onBlur={() => setDraftText(null)}
        onKeyDown={handleKeyDown}
        className="w-16 min-h-[44px] text-center font-heading font-bold text-base bg-surface text-text-primary tabular-nums focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent"
      />
      <button
        type="button"
        disabled={disabled || atMax}
        aria-label={label ? `${label} বাড়ান` : "মান বাড়ান"}
        onMouseDown={() => startHold(step)}
        onMouseUp={stopHold}
        onMouseLeave={stopHold}
        onTouchStart={() => startHold(step)}
        onTouchEnd={stopHold}
        onClick={() => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          applyDelta(step);
        }}
        className="w-12 h-12 min-w-[44px] min-h-[44px] flex items-center justify-center text-lg font-bold text-text-primary bg-surface-raised hover:bg-bg-tertiary active:scale-95 border-l border-border disabled:opacity-40 disabled:cursor-not-allowed select-none transition-colors"
      >
        +
      </button>
    </div>
  );
}
