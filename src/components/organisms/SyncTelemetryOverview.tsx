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
}: SyncTelemetryOverviewProps) {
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
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={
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
              : "এখনই সিঙ্ক চেষ্টা করুন"}
          </Button>
          {onBackfill && (
            <Button
              size="sm"
              variant="secondary"
              disabled={
                busyAction === "backfill" ||
                busyAction === "retry" ||
                runtime.draining ||
                !runtime.online ||
                !runtime.configured
              }
              onClick={onBackfill}
            >
              {busyAction === "backfill"
                ? "ক্লাউডে পাঠানো হচ্ছে…"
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
