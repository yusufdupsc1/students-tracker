import { useEffect, useState } from "react";
import {
  SW_NEED_REFRESH_EVENT,
  type SwNeedRefreshDetail,
} from "../../lib/swUpdate";
import { hasActiveUnsavedWorkGuard } from "../../lib/spreadsheet";
import { Button } from "../atoms";

/**
 * Bengali prompt shown when a new service worker is waiting. The update is
 * never applied automatically: the prompt is deferred while any unsaved-work
 * guard (spreadsheet beforeunload guards) is active, so a deploy cannot
 * strand data-entry edits mid-session.
 */
export function SwUpdatePrompt() {
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const onNeedRefresh = (event: Event) => {
      const detail = (event as CustomEvent<SwNeedRefreshDetail>).detail;
      if (detail && typeof detail.update === "function") {
        setUpdate(() => detail.update);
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

  if (update === null || blocked) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 p-3 pointer-events-none sm:p-4">
      <div
        role="alertdialog"
        aria-label="অ্যাপ আপডেট"
        className="pointer-events-auto mx-auto max-w-xl rounded-2xl border border-border bg-surface shadow-xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-text-primary">
            অ্যাপের নতুন সংস্করণ পাওয়া গেছে
          </p>
          <p className="text-xs text-text-secondary mt-0.5">
            আপডেট করতে রিলোড হবে। সংরক্ষণ করা হয়নি এমন কাজ থাকলে আগে সেভ করুন।
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" onClick={() => setUpdate(null)}>
            পরে
          </Button>
          <Button variant="primary" size="sm" onClick={() => update()}>
            এখনই আপডেট করুন
          </Button>
        </div>
      </div>
    </div>
  );
}
