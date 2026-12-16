import { useEffect, useState } from "react";
import type { OutboxCounts, SyncRuntimeState } from "../../hooks/useSyncStatus";
import { toBn } from "../../lib/numerals";
import { Button } from "../atoms";

const CIRCUIT_LABELS: Record<SyncRuntimeState["circuit"]["state"], string> = {
  closed: "স্বাভাবিক (Closed)",
  open: "বিরতিতে (Open)",
  half_open: "পরীক্ষাধীন (Half-Open)",
};

export interface SyncTelemetryOverviewProps {
  readonly counts: OutboxCounts;
  readonly conflictsCount: number;
  readonly deadCount: number;
  readonly runtime: SyncRuntimeState;
  readonly busyAction: string | null;
  readonly onRetry: () => void;
  readonly onBackfill?: (() => void) | undefined;
  readonly onExportDead: () => void;
  readonly backfillCooldownSec?: number | undefined;
  readonly backfillFeedback?: string | null | undefined;
  readonly canSyncPush?: boolean | undefined;
}

/**
 * Sync outbox metric tiles, circuit-breaker panel, and retry/export toolbar.
 */
export function SyncTelemetryOverview({
  counts,
  conflictsCount,
  deadCount,
  runtime,
  busyAction,
  onRetry,
  onBackfill,
  onExportDead,
  backfillCooldownSec = 0,
  backfillFeedback,
  canSyncPush = true,
}: SyncTelemetryOverviewProps) {
  const remaining = counts.pending + counts.inflight;
  const [peakRemaining, setPeakRemaining] = useState(remaining);

  useEffect(() => {
    if (remaining === 0 && !runtime.draining) {
      setPeakRemaining(0);
    } else if (remaining > peakRemaining) {
      setPeakRemaining(remaining);
    }
  }, [remaining, runtime.draining, peakRemaining]);

  const showProgress =
    (runtime.draining || busyAction === "backfill") && peakRemaining > 0;
  const completed = Math.max(0, peakRemaining - remaining);
  const progressPct =
    peakRemaining > 0
      ? Math.min(100, Math.round((completed / peakRemaining) * 100))
      : 0;
  const isAllSynced =
    counts.pending === 0 &&
    counts.inflight === 0 &&
    counts.failed === 0 &&
    deadCount === 0 &&
    conflictsCount === 0 &&
    runtime.online &&
    runtime.configured &&
    runtime.circuit.state === "closed" &&
    !runtime.draining &&
    !runtime.lastSyncError;

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-surface-raised border border-border">
          <p className="text-xs text-text-secondary">অপেক্ষমাণ</p>
          <p className="text-lg font-bold text-text-primary">
            {toBn(counts.pending + counts.inflight)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-warning-subtle border border-warning/40">
          <p className="text-xs text-warning">রিট্রাই</p>
          <p className="text-lg font-bold text-text-primary">
            {toBn(counts.failed)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-danger-subtle border border-danger/40">
          <p className="text-xs text-danger">ডেড-লেটার</p>
          <p className="text-lg font-bold text-text-primary">
            {toBn(counts.dead)}
          </p>
        </div>
        <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800">
          <p className="text-xs text-purple-800 dark:text-purple-300">দ্বন্দ্ব</p>
          <p className="text-lg font-bold text-purple-950 dark:text-purple-100">
            {toBn(conflictsCount)}
          </p>
        </div>
      </div>

      {showProgress && (
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="সিঙ্ক অগ্রগতি"
          className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-bd-green-900 dark:text-emerald-200 tabular-nums">
            <span>
              সিঙ্ক অগ্রগতি: {toBn(completed)} / {toBn(peakRemaining)} সম্পন্ন
            </span>
            <span>{toBn(progressPct)}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-emerald-200/70 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-bd-green-700 dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.max(6, progressPct)}%` }}
            />
          </div>
        </div>
      )}

      <div className="p-3.5 rounded-xl bg-surface-raised border border-border text-xs space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-text-secondary">
            সার্কিট ব্রেকার:{" "}
            <strong>{CIRCUIT_LABELS[runtime.circuit.state]}</strong>
          </span>
          <span className="text-text-secondary">
            সংযোগ:{" "}
            <strong>
              {runtime.online
                ? runtime.realtimeConnected
                  ? "অনলাইন • লাইভ স্ট্রিমিং"
                  : "অনলাইন"
                : "অফলাইন"}
            </strong>
          </span>
        </div>
        {!runtime.configured && (
          <p className="text-warning">
            {runtime.envConfigured
              ? "সার্ভার যুক্ত আছে — ক্লাউড সিঙ্ক চালু করতে অনলাইনে পুনরায় লগইন করুন।"
              : "সার্ভার এন্ডপয়েন্ট এখনো যুক্ত নয় — পরিবর্তনগুলো লোকাল আউটবক্সে নিরাপদে জমা আছে।"}
          </p>
        )}
        {runtime.lastSyncError && (
          <p className="text-danger font-medium break-words">
            সর্বশেষ ত্রুটি: {runtime.lastSyncError}
          </p>
        )}
        {backfillFeedback && (
          <p
            role="status"
            className="text-bd-green-800 dark:text-emerald-300 font-medium break-words"
          >
            {backfillFeedback}
          </p>
        )}
      </div>

      {!canSyncPush && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-200 leading-relaxed"
        >
          অ্যাডমিন-অনলি সিঙ্ক লক সক্রিয় — আপনার ইনপুট করা ডেটা নিরাপদে লোকাল কিউতে
          জমা আছে। শুধুমাত্র অ্যাডমিন যাচাই করে ক্লাউডে সিঙ্ক করতে পারবেন।
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {canSyncPush && (
            <Button
              size="sm"
              disabled={
                isAllSynced ||
                busyAction === "retry" ||
                busyAction === "backfill" ||
                runtime.draining ||
                !runtime.online ||
                !runtime.configured
              }
              onClick={onRetry}
            >
              {runtime.draining || busyAction === "retry"
                ? "সিঙ্ক হচ্ছে…"
                : isAllSynced
                  ? "সব ডেটা সিঙ্কড ✓"
                  : "এখনই সিঙ্ক চেষ্টা করুন"}
            </Button>
          )}
          {canSyncPush && onBackfill && (
            <Button
              size="sm"
              variant="secondary"
              disabled={
                backfillCooldownSec > 0 ||
                busyAction === "backfill" ||
                busyAction === "retry" ||
                runtime.draining ||
                !runtime.online ||
                !runtime.configured
              }
              onClick={onBackfill}
            >
              {busyAction === "backfill"
                ? "ক্লাউড যাচাই হচ্ছে…"
                : backfillCooldownSec > 0
                  ? `আপ-টু-ডেট ✓ (${toBn(backfillCooldownSec)}s)`
                  : isAllSynced
                    ? "ক্লাউড মিলিয়ে দেখুন"
                    : "লোকাল ডেটা ক্লাউডে পাঠান"}
            </Button>
          )}
        </div>
        {deadCount > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busyAction === "export"}
            onClick={onExportDead}
          >
            ডেড-লেটার JSON এক্সপোর্ট
          </Button>
        )}
      </div>
    </>
  );
}
