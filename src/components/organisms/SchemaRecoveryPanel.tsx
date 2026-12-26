import { useState } from "react";
import { Button } from "../atoms";

export interface SchemaRecoveryPanelProps {
  /** Safely clear stale Service Worker / browser cache without deleting IndexedDB data, then reload. */
  readonly onRefreshAppCache?: (() => Promise<void>) | undefined;
  /** Download a raw rescue export of every local store. */
  readonly onDownloadRescueBackup?: (() => Promise<void>) | undefined;
  /** Irreversibly delete the app database, then start fresh. */
  readonly onClearDatabase?: (() => Promise<void>) | undefined;
}

/**
 * Guided recovery for an unsupported (newer) on-device schema: rescue
 * backup first, then an explicitly confirmed two-step wipe. Replaces the
 * old "run clearAppIndexedDB() in the console" instruction.
 */
export function SchemaRecoveryPanel({
  onRefreshAppCache,
  onDownloadRescueBackup,
  onClearDatabase,
}: SchemaRecoveryPanelProps) {
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const runRefreshCache = async () => {
    if (!onRefreshAppCache) return;
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      await onRefreshAppCache();
      window.location.reload();
    } catch {
      setRecoveryBusy(false);
      setRecoveryError(
        "অ্যাপ ক্যাশ পরিষ্কার করা যায়নি। ব্রাউজার রিফ্রেশ করে আবার চেষ্টা করুন।",
      );
    }
  };

  const runRescue = async () => {
    if (!onDownloadRescueBackup) return;
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      await onDownloadRescueBackup();
    } catch {
      setRecoveryError(
        "ব্যাকআপ নেওয়া যায়নি। আবার চেষ্টা করুন বা অন্য ডিভাইস থেকে সাহায্য নিন।",
      );
    } finally {
      setRecoveryBusy(false);
    }
  };

  const runClear = async () => {
    if (!onClearDatabase) return;
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      await onClearDatabase();
      window.location.reload();
    } catch {
      setRecoveryBusy(false);
      setRecoveryError(
        "ডেটাবেস মুছে ফেলা যায়নি। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।",
      );
    }
  };

  return (
    <section
      aria-label="ডেটা উদ্ধার ও পুনরুদ্ধার"
      className="rounded-xl border border-border bg-bg-secondary p-4 space-y-3"
    >
      <h2 className="text-sm font-bold text-text-primary">
        ডেটা উদ্ধার / Data Recovery
      </h2>
      <p className="text-xs text-text-secondary">
        এই ডিভাইসের ডেটাবেস অ্যাপের চেয়ে নতুন সংস্করণে আছে। প্রথমে উদ্ধার ব্যাকআপ নিন
        — এটি সব টেবিলের কাঁচা ডেটার একটি ফাইল। ডেটাবেস মুছে ফেললে এই ডিভাইসের
        ডেটা স্থায়ীভাবে হারিয়ে যাবে।
      </p>
      {recoveryError && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {recoveryError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {onRefreshAppCache && (
          <Button
            variant="primary"
            onClick={() => {
              void runRefreshCache();
            }}
            disabled={recoveryBusy}
          >
            অ্যাপ আপডেট ও রিলোড করুন (ডেটা নিরাপদ থাকবে)
          </Button>
        )}
        {onDownloadRescueBackup && (
          <Button
            variant="primary"
            onClick={() => {
              void runRescue();
            }}
            disabled={recoveryBusy}
          >
            উদ্ধার ব্যাকআপ ডাউনলোড করুন
          </Button>
        )}
        {onClearDatabase && !confirmingClear && (
          <Button
            variant="outline"
            onClick={() => setConfirmingClear(true)}
            disabled={recoveryBusy}
          >
            ডেটাবেস মুছে নতুন করে শুরু করুন
          </Button>
        )}
      </div>
      {confirmingClear && onClearDatabase && (
        <div
          role="alertdialog"
          aria-label="মুছে ফেলা নিশ্চিত করুন"
          className="rounded-lg border border-danger bg-danger-subtle p-3 space-y-2"
        >
          <p className="text-xs font-bold text-text-primary">
            নিশ্চিত করুন: এই ডিভাইসের সব ডেটা মুছে যাবে। উদ্ধার ব্যাকআপ না নিয়ে থাকলে
            আগে ব্যাকআপ বোতামটি ব্যবহার করুন।
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              onClick={() => {
                void runClear();
              }}
              disabled={recoveryBusy}
            >
              হ্যাঁ, সব ডেটা মুছে ফেলুন
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirmingClear(false)}
              disabled={recoveryBusy}
            >
              বাতিল
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
