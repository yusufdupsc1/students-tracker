import React, { useCallback, useRef, useEffect } from "react";
import { parseLocalizedNumber, toBn } from "../lib/numerals";

export interface NumericStepperProps {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  largeStep?: number;
  label?: string;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
  id?: string;
}

/**
 * NumericStepper — Flagship One-Thumb Stepper Primitive
 * Adheres to The Flagship Design Constitution:
 * - 48px × 48px touch targets for single-thumb classroom use
 * - WAI-ARIA spinbutton keyboard contract (ArrowUp/Down, PageUp/Down, Home/End)
 * - Automatic Bengali numeral support (০-৯) via parseLocalizedNumber & toBn
 * - Boundary clamping & haptic feedback on touch
 * - RTL-safe logical CSS properties (padding-inline, margin-inline)
 */
export function NumericStepper({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  largeStep = 5,
  label = "নম্বর",
  disabled = false,
  className = "",
  autoFocus = false,
  id,
}: NumericStepperProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressIntervalRef = useRef<number | null>(null);

  const numericValue = typeof value === "number" && !isNaN(value) ? value : null;

  const triggerHaptic = useCallback(() => {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(10);
      } catch {
        // Haptic failure is non-fatal
      }
    }
  }, []);

  const clamp = useCallback(
    (val: number): number => {
      return Math.min(Math.max(val, min), max);
    },
    [min, max]
  );

  const increment = useCallback(
    (delta: number) => {
      if (disabled) return;
      triggerHaptic();
      const current = numericValue ?? (delta > 0 ? min : max);
      const next = clamp(current + delta);
      onChange(next);
    },
    [disabled, triggerHaptic, numericValue, min, max, clamp, onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    switch (e.key) {
      case "ArrowUp":
        e.preventDefault();
        increment(step);
        break;
      case "ArrowDown":
        e.preventDefault();
        increment(-step);
        break;
      case "PageUp":
        e.preventDefault();
        increment(largeStep);
        break;
      case "PageDown":
        e.preventDefault();
        increment(-largeStep);
        break;
      case "Home":
        e.preventDefault();
        triggerHaptic();
        onChange(min);
        break;
      case "End":
        e.preventDefault();
        triggerHaptic();
        onChange(max);
        break;
      default:
        break;
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw.trim() === "") {
      onChange(null);
      return;
    }
    const parsed = parseLocalizedNumber(raw);
    if (!isNaN(parsed)) {
      onChange(clamp(parsed));
    }
  };

  const startLongPress = (delta: number) => {
    if (disabled) return;
    increment(delta);
    longPressTimerRef.current = window.setTimeout(() => {
      longPressIntervalRef.current = window.setInterval(() => {
        increment(delta);
      }, 100);
    }, 400);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressIntervalRef.current) {
      clearInterval(longPressIntervalRef.current);
      longPressIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  const displayString = numericValue !== null ? toBn(numericValue) : "";

  return (
    <div
      className={`inline-flex items-center gap-1.5 p-1 rounded-md border border-border bg-surface-raised transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20 ${className}`}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        disabled={disabled || (numericValue !== null && numericValue <= min)}
        onClick={() => increment(-step)}
        onMouseDown={() => startLongPress(-step)}
        onMouseUp={clearLongPress}
        onMouseLeave={clearLongPress}
        onTouchStart={() => startLongPress(-step)}
        onTouchEnd={clearLongPress}
        aria-label={`${label} কমান (${step})`}
        className="w-12 h-12 flex items-center justify-center rounded-md border border-border bg-surface text-text-primary text-body font-bold hover:bg-accent-subtle hover:text-accent hover:border-accent active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all touch-manipulation select-none"
      >
        <span aria-hidden="true" className="text-xl leading-none">−</span>
      </button>

      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        pattern="[0-9০-৯]*"
        value={displayString}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        autoFocus={autoFocus}
        role="spinbutton"
        aria-valuenow={numericValue ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-label={label}
        className="w-16 h-12 text-center text-body font-bold tabular-nums text-text-primary bg-surface border border-border rounded-md px-2 focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent select-all"
        placeholder="—"
      />

      <button
        type="button"
        disabled={disabled || (numericValue !== null && numericValue >= max)}
        onClick={() => increment(step)}
        onMouseDown={() => startLongPress(step)}
        onMouseUp={clearLongPress}
        onMouseLeave={clearLongPress}
        onTouchStart={() => startLongPress(step)}
        onTouchEnd={clearLongPress}
        aria-label={`${label} বাড়ান (${step})`}
        className="w-12 h-12 flex items-center justify-center rounded-md border border-border bg-surface text-text-primary text-body font-bold hover:bg-accent-subtle hover:text-accent hover:border-accent active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all touch-manipulation select-none"
      >
        <span aria-hidden="true" className="text-xl leading-none">+</span>
      </button>
    </div>
  );
}
