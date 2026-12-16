import { useEffect, useState } from "react";
import { AppLogoMark } from "./AppLogoMark";

export interface PageLoaderProps {
  readonly text?: string | undefined;
  /**
   * Optional delay (in ms) before revealing the loader UI.
   * Prevents jarring loading flashes during fast local/cached route switches.
   */
  readonly delayMs?: number | undefined;
}

/**
 * Flagship modern loading state atom with frosted DPE emblem and sleek indeterminate progress bar.
 */
export default function PageLoader({ text, delayMs = 0 }: PageLoaderProps) {
  const [visible, setVisible] = useState(delayMs <= 0);

  useEffect(() => {
    if (delayMs <= 0) {
      setVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!visible) {
    return (
      <div
        className="min-h-[40vh]"
        role="status"
        aria-label={text || "লোড হচ্ছে"}
      />
    );
  }

  return (
    <div
      className="min-h-[60vh] flex flex-col items-center justify-center py-16 px-4"
      role="status"
      aria-label={text || "লোড হচ্ছে"}
    >
      <div className="relative flex flex-col items-center">
        <div
          aria-hidden="true"
          className="absolute -inset-6 rounded-full bg-emerald-500/15 dark:bg-emerald-400/10 blur-2xl pointer-events-none"
        />
        <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-bd-green-800 to-bd-green-950 border border-emerald-400/30 shadow-lg shadow-bd-green-900/25 flex items-center justify-center">
          <AppLogoMark size={32} />
        </div>
        <div
          aria-hidden="true"
          className="mt-4 w-36 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
        >
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600 animate-[bdgps-slide_1.15s_cubic-bezier(0.4,0,0.2,1)_infinite]" />
        </div>
        <p className="mt-3 text-body-sm text-text-secondary font-medium font-body leading-relaxed">
          {text || "লোড হচ্ছে…"}
        </p>
      </div>
      <span className="sr-only">লোড হচ্ছে…</span>
    </div>
  );
}
