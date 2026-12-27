import { useCallback, useEffect, useState } from "react";
import {
  SW_NEED_REFRESH_EVENT,
  clearPendingSwUpdate,
  getPendingSwUpdate,
  isSwUpdateSnoozed,
  snoozeSwUpdate,
  type SwNeedRefreshDetail,
} from "../../lib/swUpdate";
import { hasActiveUnsavedWorkGuard } from "../../lib/spreadsheet";
import { Button } from "../atoms";

const UPDATE_RECOVERY_TIMEOUT_MS = 8000;

/**
 * Bengali prompt shown when a new service worker is waiting. The update is
 * never applied automatically: the prompt is deferred while any unsaved-work
 * guard (spreadsheet beforeunload guards) is active, so a deploy cannot
 * strand data-entry edits mid-session.
 *
 * v2.75 improvements:
 * - Picks up any waiting update fired before React finished mounting.
 * - Snoozes repeated prompts for 30 minutes when dismissed ("পরে" / Escape).
 * - Floats above the mobile bottom navigation bar (`bottom-20 md:bottom-4`)
 *   and is strictly hidden during printing (`print:hidden`).
 * - Guards against double-taps with an inline updating state.
 */
export function SwUpdatePrompt() {
  const [update, setUpdate] = useState<(() => void) | null>(() =>
    isSwUpdateSnoozed() ? null : getPendingSwUpdate(),
  );
  const [blocked, setBlocked] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    const onNeedRefresh = (event: Event) => {
      if (isSwUpdateSnoozed()) return;
      const detail = (event as CustomEvent<SwNeedRefreshDetail>).detail;
      if (detail && typeof detail.update === "function") {
        setUpdate(() => detail.update);
        setIsUpdating(false);
      }
    };
    window.addEventListener(SW_NEED_REFRESH_EVENT, onNeedRefresh);
    return () =>
      window.removeEventListener(SW_NEED_REFRESH_EVENT, onNeedRefresh);
  }, []);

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

  useEffect(() => {
    if (!isUpdating) return undefined;
    const recoveryTimer = setTimeout(() => {
      setIsUpdating(false);
    }, UPDATE_RECOVERY_TIMEOUT_MS);
    return () => clearTimeout(recoveryTimer);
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
    return null;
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
