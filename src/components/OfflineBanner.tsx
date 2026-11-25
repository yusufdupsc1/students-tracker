import { useState, useEffect } from "react";
import { CheckIcon, ClockIcon } from "./Icons";
import { toBn } from "../lib/numerals";

export interface OfflineBannerProps {
  pendingOutboxCount?: number;
  onRetrySync?: () => void;
  className?: string;
}

/**
 * OfflineBanner — Flagship 3-Tier Offline Telemetry Primitive
 * Adheres to The Flagship Design Constitution:
 * - Transparent state feedback (Offline vs Syncing vs Online)
 * - Non-blocking ambient presence with safe-area support
 * - Actionable retry button for outbox mutations
 * - WCAG 2.2 AA / AAA contrast & aria-live announcements
 */
export function OfflineBanner({
  pendingOutboxCount = 0,
  onRetrySync,
  className = "",
}: OfflineBannerProps) {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [justReconnected, setJustReconnected] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      setIsOffline(false);
      setJustReconnected(true);
      setDismissed(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => setJustReconnected(false), 3500);
    };

    const handleOffline = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      setIsOffline(true);
      setJustReconnected(false);
      setDismissed(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (dismissed || (!isOffline && !justReconnected && pendingOutboxCount === 0)) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      className={`fixed top-0 inset-x-0 z-50 flex justify-center pt-[max(var(--space-8),env(safe-area-inset-top,0px))] px-3 pointer-events-none no-print transition-all duration-normal ${className}`}
    >
      <div
        className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-2 rounded-full border shadow-lg backdrop-blur-md max-w-lg w-full transition-all duration-normal ${
          isOffline
            ? "bg-amber-100 dark:bg-amber-950/90 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800"
            : justReconnected
              ? "bg-emerald-100 dark:bg-emerald-950/90 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800"
              : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 flex items-center justify-center">
            {isOffline ? (
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600 dark:bg-amber-400 animate-pulse" />
            ) : justReconnected ? (
              <CheckIcon size={16} className="text-emerald-700 dark:text-emerald-400" />
            ) : (
              <ClockIcon size={16} className="text-slate-700 dark:text-slate-300" />
            )}
          </span>

          <span className="text-body-sm font-semibold truncate font-heading">
            {isOffline ? (
              <span>ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে</span>
            ) : justReconnected ? (
              <span>অনলাইন — সকল তথ্য সফলভাবে সিঙ্ক হয়েছে</span>
            ) : (
              <span>{toBn(pendingOutboxCount)}টি পরিবর্তন সিঙ্ক অপেক্ষমাণ</span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {pendingOutboxCount > 0 && onRetrySync && !isOffline && (
            <button
              type="button"
              onClick={onRetrySync}
              className="text-caption font-bold px-2.5 py-1 rounded-md bg-accent text-white hover:bg-accent-hover active:scale-95 transition-all"
            >
              এখনই সিঙ্ক
            </button>
          )}

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="বার্তা বন্ধ করুন"
            className="w-7 h-7 flex items-center justify-center rounded-full text-text-tertiary hover:text-text-primary hover:bg-surface active:scale-95 transition-all"
          >
            ✕
          </button>
        </div>
      </div>
    </aside>
  );
}
