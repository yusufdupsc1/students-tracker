import { useCallback, useEffect, useState } from "react";
import {
  SW_NEED_REFRESH_EVENT,
  clearPendingSwUpdate,
  consumeSwJustUpdated,
  getPendingSwUpdate,
  isSwUpdateSnoozed,
  snoozeSwUpdate,
  type SwNeedRefreshDetail,
} from "../../lib/swUpdate";
import { hasActiveUnsavedWorkGuard } from "../../lib/spreadsheet";
import { Button } from "../atoms";

const UPDATE_STUCK_FALLBACK_MS = 5000;
const UPDATE_COMPLETE_AUTO_HIDE_MS = 4000;

/**
 * Bengali prompt shown when a new service worker is waiting. The update is
 * never applied automatically: the prompt is deferred while any unsaved-work
 * guard (spreadsheet beforeunload guards) is active, so a deploy cannot
 * strand data-entry edits mid-session.
 *
 * After the update reloads the app, displays a brief auto-dismissing
 * "অ্যাপ সফলভাবে আপডেট হয়েছে" confirmation banner so the user gets clear
 * completion feedback and the prompt never stays stuck on screen.
 */
export function SwUpdatePrompt() {
  const [update, setUpdate] = useState<(() => void) | null>(() =>
    isSwUpdateSnoozed() ? null : getPendingSwUpdate(),
  );
  const [blocked, setBlocked] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [justUpdated, setJustUpdated] = useState<boolean>(() =>
    consumeSwJustUpdated(),
  );

  useEffect(() => {
    const onNeedRefresh = (event: Event) => {
      if (isSwUpdateSnoozed()) return;
      const detail = (event as CustomEvent<SwNeedRefreshDetail>).detail;
      if (detail && typeof detail.update === "function") {
        setJustUpdated(false);
        setUpdate(() => detail.update);
        setIsUpdating(false);
      }
    };
    window.addEventListener(SW_NEED_REFRESH_EVENT, onNeedRefresh);
    return () =>
      window.removeEventListener(SW_NEED_REFRESH_EVENT, onNeedRefresh);
  }, []);

  useEffect(() => {
    if (!justUpdated) return undefined;
    const hideTimer = setTimeout(() => {
      setJustUpdated(false);
    }, UPDATE_COMPLETE_AUTO_HIDE_MS);
    return () => clearTimeout(hideTimer);
  }, [justUpdated]);

  useEffect(() => {
    if (update === null) return;
    if (!hasActiveUnsavedWorkGuard()) {
      setBlocked(false);
      return undefined;
    }
    setBlocked(true);
    const timer = setInterval(() => {
      if (!hasActiveUnsavedWorkGuard()) {
        setBlocked(false);
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [update]);

  const handleDismiss = useCallback(() => {
    if (isUpdating) return;
    snoozeSwUpdate();
    setUpdate(null);
  }, [isUpdating]);

  const handleConfirmUpdate = useCallback(() => {
    if (!update || isUpdating) return;
    setIsUpdating(true);
    clearPendingSwUpdate();
    update();
  }, [update, isUpdating]);

  // Safety net: if reload was prevented or delayed beyond 5s, never leave
  // the update popup stuck open on screen.
  useEffect(() => {
    if (!isUpdating) return undefined;
    const fallbackTimer = setTimeout(() => {
      setIsUpdating(false);
      setUpdate(null);
      setJustUpdated(true);
    }, UPDATE_STUCK_FALLBACK_MS);
    return () => clearTimeout(fallbackTimer);
  }, [isUpdating]);

  useEffect(() => {
    if (update === null || blocked) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleDismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [update, blocked, handleDismiss]);

  if (update === null || blocked) {
    if (!justUpdated) return null;
    return (
      <div className="print:hidden fixed inset-x-0 bottom-20 md:bottom-4 z-50 px-3 sm:px-4 pointer-events-none">
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-emerald-300 dark:border-emerald-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="shrink-0 w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-sm"
            >
              ✓
            </span>
            <p className="text-sm font-bold text-text-primary leading-snug">
              অ্যাপ সফলভাবে আপডেট হয়েছে
            </p>
          </div>
          <button
            type="button"
            aria-label="বন্ধ করুন"
            onClick={() => setJustUpdated(false)}
            className="shrink-0 min-h-[36px] min-w-[36px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-sm font-bold transition-colors"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="print:hidden fixed inset-x-0 bottom-20 md:bottom-4 z-50 px-3 sm:px-4 pointer-events-none">
      <div
        role="alertdialog"
        aria-label="অ্যাপ আপডেট"
        className="pointer-events-auto mx-auto max-w-xl rounded-2xl border border-bd-green-200 dark:border-bd-green-800/70 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div
            aria-hidden="true"
            className="mt-0.5 shrink-0 w-9 h-9 rounded-xl bg-bd-green-50 dark:bg-bd-green-950/60 border border-bd-green-200/80 dark:border-bd-green-800/60 flex items-center justify-center text-bd-green-700 dark:text-bd-green-300"
          >
            <svg
              className={`w-4 h-4 ${isUpdating ? "animate-spin" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-text-primary leading-snug">
              অ্যাপের নতুন সংস্করণ পাওয়া গেছে
            </p>
            <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">
              নতুন সুবিধা ও সুরক্ষা আপডেট পেতে রিলোড করুন। অসমাপ্ত কাজ থাকলে আগে সেভ
              করুন।
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDismiss}
            disabled={isUpdating}
          >
            পরে
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleConfirmUpdate}
            disabled={isUpdating}
          >
            {isUpdating ? "আপডেট হচ্ছে..." : "এখনই আপডেট করুন"}
          </Button>
        </div>
      </div>
    </div>
  );
}
