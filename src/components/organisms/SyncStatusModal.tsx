import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { SyncConflictRecord, SyncOutboxRecord } from "../../domain";
import type {
  OutboxCounts,
  SyncRuntimeState,
  SyncUiStatus,
} from "../../hooks/useSyncStatus";
import { toBn } from "../../lib/numerals";
import {
  formatConflictValue,
  triggerJsonDownload,
} from "../../lib/syncModalUtils";
import { Badge, type BadgeTone } from "../atoms";
import { ConflictResolverDialog } from "../molecules/ConflictResolverDialog";
import { SYNC_ENTITY_LABELS, SyncDeadLetterPanel } from "./SyncDeadLetterPanel";
import { SyncTelemetryOverview } from "./SyncTelemetryOverview";

export interface SyncStatusModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly status: SyncUiStatus;
  readonly canSyncPush?: boolean | undefined;
  readonly counts: OutboxCounts;
  readonly runtime: SyncRuntimeState;
  readonly deadItems: readonly SyncOutboxRecord[];
  readonly conflicts: readonly SyncConflictRecord[];
  readonly onRetrySync: () => Promise<unknown> | void;
  readonly onBackfillLocal?: (() => Promise<unknown> | void) | undefined;
  readonly onReplayDead: (
    opId: string,
    patchedPayload?: Record<string, unknown>,
  ) => Promise<unknown> | void;
  readonly onExportDeadJson: () => Promise<string | null>;
  readonly onResolveConflict: (
    conflictId: string,
    choice: "local" | "remote",
  ) => Promise<void>;
}

const STATUS_BADGE: Record<SyncUiStatus, { label: string; tone: BadgeTone }> = {
  synced: { label: "সিঙ্কড", tone: "success" },
  pending: { label: "অপেক্ষমাণ", tone: "info" },
  offline: { label: "অফলাইন", tone: "warning" },
  error: { label: "সিঙ্ক ত্রুটি", tone: "danger" },
};

/**
 * Sync queue telemetry, dead-letter management, and conflict resolution modal organism.
 */
export function SyncStatusModal({
  isOpen,
  onClose,
  status,
  canSyncPush = true,
  counts,
  runtime,
  deadItems,
  conflicts,
  onRetrySync,
  onBackfillLocal,
  onReplayDead,
  onExportDeadJson,
  onResolveConflict,
}: SyncStatusModalProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportedPreview, setExportedPreview] = useState<string | null>(null);
  const [activeConflict, setActiveConflict] =
    useState<SyncConflictRecord | null>(null);
  const [backfillCooldownSec, setBackfillCooldownSec] = useState(0);
  const [backfillFeedback, setBackfillFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (backfillCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setBackfillCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [backfillCooldownSec]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !activeConflict) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, activeConflict, onClose]);

  if (!isOpen) return null;

  const badge = STATUS_BADGE[status];

  const runAction = async (key: string, fn: () => Promise<unknown> | void) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const modalContent = (
    <>
      <div
        className="print:hidden fixed inset-0 w-full z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sync-status-modal-title"
          className="bg-surface mx-auto rounded-2xl border border-border shadow-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-border flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2
                id="sync-status-modal-title"
                className="font-heading font-bold text-text-primary text-sm sm:text-base leading-snug"
              >
                সিঙ্ক ও আউটবক্স অবস্থা
              </h2>
              <Badge tone={badge.tone} className="shrink-0 whitespace-nowrap">
                {badge.label}
              </Badge>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-text-secondary hover:bg-bg-secondary font-bold"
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

          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
            <SyncTelemetryOverview
              counts={counts}
              conflictsCount={conflicts.length}
              deadCount={deadItems.length}
              runtime={runtime}
              canSyncPush={canSyncPush}
              busyAction={busyAction}
              onRetry={() => void runAction("retry", () => onRetrySync())}
              backfillCooldownSec={backfillCooldownSec}
              backfillFeedback={backfillFeedback}
              onBackfill={
                onBackfillLocal
                  ? () =>
                      void runAction("backfill", async () => {
                        setBackfillFeedback(null);
                        const res = (await onBackfillLocal()) as
                          | {
                              alreadyUpToDate?: boolean;
                              synced?: number;
                              skippedUnchanged?: number;
                            }
                          | null
                          | undefined;
                        if (res && typeof res === "object") {
                          if (res.alreadyUpToDate) {
                            setBackfillFeedback(
                              "সব ডেটা ইতিমধ্যেই ক্লাউডে আপ-টু-ডেট আছে — কোনো অপ্রয়োজনীয় রাইট হয়নি ✓",
                            );
                          } else {
                            const syncedN = res.synced ?? 0;
                            const skippedN = res.skippedUnchanged ?? 0;
                            setBackfillFeedback(
                              skippedN > 0
                                ? `${toBn(syncedN)}টি পরিবর্তিত রেকর্ড সিঙ্ক হয়েছে (${toBn(skippedN)}টি অপরিবর্তিত স্কিপ) ✓`
                                : `${toBn(syncedN)}টি রেকর্ড ক্লাউডে সিঙ্ক হয়েছে ✓`,
                            );
                          }
                          setBackfillCooldownSec(30);
                        }
                      })
                  : undefined
              }
              onExportDead={() =>
                void runAction("export", async () => {
                  const json = await onExportDeadJson();
                  if (json) {
                    setExportedPreview(json);
                    triggerJsonDownload(
                      `sync-dead-letter-${new Date().toISOString().slice(0, 10)}.json`,
                      json,
                    );
                  }
                })
              }
            />

            <SyncDeadLetterPanel
              conflicts={conflicts}
              deadItems={deadItems}
              busyAction={busyAction}
              exportedPreview={exportedPreview}
              onResolveClick={setActiveConflict}
              onReplayDead={(opId) =>
                void runAction(`replay:${opId}`, () => onReplayDead(opId))
              }
            />
          </div>
        </div>
      </div>

      {activeConflict && (
        <ConflictResolverDialog
          isOpen
          onClose={() => setActiveConflict(null)}
          entityNameBn={`${SYNC_ENTITY_LABELS[activeConflict.entity] ?? activeConflict.entity} (${activeConflict.entityId})`}
          fieldLabelBn={activeConflict.fieldPath}
          localVersion={{
            labelBn: "লোকাল",
            authorBn: "লোকাল সংস্করণ",
            timestampBn: activeConflict.createdAt.slice(0, 16),
            value: formatConflictValue(activeConflict.localValue),
          }}
          remoteVersion={{
            labelBn: "সার্ভার",
            authorBn:
              activeConflict.serverVersion !== undefined
                ? `সার্ভার (v${toBn(activeConflict.serverVersion)})`
                : "সার্ভার",
            timestampBn: activeConflict.createdAt.slice(0, 16),
            value: formatConflictValue(activeConflict.remoteValue),
          }}
          onResolve={(choice) => {
            const targetId = activeConflict.id;
            setActiveConflict(null);
            void onResolveConflict(targetId, choice);
          }}
        />
      )}
    </>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
