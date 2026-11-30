import { useEffect, useState } from "react";
import type { SyncConflictRecord, SyncOutboxRecord } from "../domain";
import type { OutboxCounts } from "../repositories/outboxRepo";
import type { SyncRuntimeState } from "../services/syncService";
import type { SyncUiStatus } from "../hooks/useSyncStatus";
import { toBn } from "../lib/numerals";
import { ConflictResolverDialog } from "./ConflictResolverDialog";

export interface SyncStatusModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly status: SyncUiStatus;
  readonly counts: OutboxCounts;
  readonly runtime: SyncRuntimeState;
  readonly deadItems: readonly SyncOutboxRecord[];
  readonly conflicts: readonly SyncConflictRecord[];
  readonly onRetrySync: () => Promise<unknown> | void;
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

const STATUS_BADGE: Record<
  SyncUiStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  synced: {
    label: "সিঙ্কড",
    badgeClass:
      "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800",
    dotClass: "bg-emerald-500",
  },
  pending: {
    label: "অপেক্ষমাণ",
    badgeClass:
      "bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800",
    dotClass: "bg-sky-500 animate-pulse",
  },
  offline: {
    label: "অফলাইন",
    badgeClass:
      "bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800",
    dotClass: "bg-amber-500",
  },
  error: {
    label: "সিঙ্ক ত্রুটি",
    badgeClass:
      "bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-800",
    dotClass: "bg-rose-600 animate-pulse",
  },
};

const CIRCUIT_LABELS: Record<SyncRuntimeState["circuit"]["state"], string> = {
  closed: "স্বাভাবিক (Closed)",
  open: "বিরতিতে (Open)",
  half_open: "পরীক্ষাধীন (Half-Open)",
};

const ENTITY_LABELS: Record<string, string> = {
  student: "শিক্ষার্থী",
  marks: "নম্বর",
  attendance: "উপস্থিতি",
  fln: "এফএলএন",
  mtr: "এমটিআর",
  school: "বিদ্যালয় সেটিংস",
  grading_scale: "গ্রেড স্কেল",
  classes: "শ্রেণি কনফিগ",
  user: "ব্যবহারকারী",
  batch_import: "ব্যাচ ইমপোর্ট / ব্যাকআপ",
};

function formatConflictValue(value: unknown): string | number {
  if (typeof value === "number" || typeof value === "string") {
    return value;
  }
  if (value === null || value === undefined) {
    return "—";
  }
  return JSON.stringify(value);
}

function triggerJsonDownload(filename: string, content: string): void {
  if (typeof URL === "undefined" || typeof document === "undefined") return;
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SyncStatusModal({
  isOpen,
  onClose,
  status,
  counts,
  runtime,
  deadItems,
  conflicts,
  onRetrySync,
  onReplayDead,
  onExportDeadJson,
  onResolveConflict,
}: SyncStatusModalProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportedPreview, setExportedPreview] = useState<string | null>(null);
  const [activeConflict, setActiveConflict] =
    useState<SyncConflictRecord | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !activeConflict) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, activeConflict, onClose]);

  if (!isOpen) return null;

  const badge = STATUS_BADGE[status];

  const handleRetry = async () => {
    setBusyAction("retry");
    try {
      await onRetrySync();
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportDead = async () => {
    setBusyAction("export");
    try {
      const json = await onExportDeadJson();
      if (json) {
        setExportedPreview(json);
        triggerJsonDownload(
          `sync-dead-letter-${new Date().toISOString().slice(0, 10)}.json`,
          json,
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleReplay = async (opId: string) => {
    setBusyAction(`replay:${opId}`);
    try {
      await onReplayDead(opId);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sync-status-modal-title"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-700 shadow-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2
                id="sync-status-modal-title"
                className="font-heading font-bold text-gray-900 dark:text-slate-100 text-base truncate"
              >
                সিঙ্ক ও আউটবক্স অবস্থা
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.badgeClass}`}
              >
                <span className={`w-2 h-2 rounded-full ${badge.dotClass}`} />
                {badge.label}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="w-8 h-8 rounded-full flex items-center justify-center text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 font-bold"
            >
              ✕
            </button>
          </div>

          <div className="p-5 space-y-4 overflow-y-auto">
            {/* Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  অপেক্ষমাণ
                </p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {toBn(counts.pending + counts.inflight)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  রিট্রাই
                </p>
                <p className="text-lg font-bold text-amber-950 dark:text-amber-100">
                  {toBn(counts.failed)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                <p className="text-xs text-rose-800 dark:text-rose-300">
                  ডেড-লেটার
                </p>
                <p className="text-lg font-bold text-rose-950 dark:text-rose-100">
                  {toBn(counts.dead)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800">
                <p className="text-xs text-purple-800 dark:text-purple-300">
                  দ্বন্দ্ব
                </p>
                <p className="text-lg font-bold text-purple-950 dark:text-purple-100">
                  {toBn(conflicts.length)}
                </p>
              </div>
            </div>

            {/* Connection & Circuit Breaker Info */}
            <div className="p-3.5 rounded-xl bg-gray-50 dark:bg-slate-800/50 border border-gray-200 dark:border-slate-700 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-gray-700 dark:text-slate-300">
                  সার্কিট ব্রেকার:{" "}
                  <strong>{CIRCUIT_LABELS[runtime.circuit.state]}</strong>
                </span>
                <span className="text-gray-700 dark:text-slate-300">
                  সংযোগ: <strong>{runtime.online ? "অনলাইন" : "অফলাইন"}</strong>
                </span>
              </div>
              {!runtime.configured && (
                <p className="text-amber-800 dark:text-amber-300">
                  সার্ভার এন্ডপয়েন্ট এখনো যুক্ত নয় — পরিবর্তনগুলো লোকাল আউটবক্সে নিরাপদে
                  জমা আছে।
                </p>
              )}
              {runtime.lastSyncError && (
                <p className="text-rose-700 dark:text-rose-300 font-medium break-words">
                  সর্বশেষ ত্রুটি: {runtime.lastSyncError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={
                  busyAction === "retry" || runtime.draining || !runtime.online
                }
                onClick={() => void handleRetry()}
                className="btn-primary text-xs px-3.5 py-2 disabled:opacity-50"
              >
                {runtime.draining || busyAction === "retry"
                  ? "সিঙ্ক হচ্ছে…"
                  : "এখনই সিঙ্ক চেষ্টা করুন"}
              </button>
              {deadItems.length > 0 && (
                <button
                  type="button"
                  disabled={busyAction === "export"}
                  onClick={() => void handleExportDead()}
                  className="px-3 py-2 rounded-xl border border-gray-300 dark:border-slate-600 text-xs font-semibold text-gray-800 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800"
                >
                  ডেড-লেটার JSON এক্সপোর্ট
                </button>
              )}
            </div>

            {/* Conflicts Queue */}
            {conflicts.length > 0 && (
              <section
                aria-label="অমীমাংসিত দ্বন্দ্ব"
                className="space-y-2 border-t border-gray-200 dark:border-slate-800 pt-3"
              >
                <h3 className="text-xs font-bold uppercase tracking-wide text-purple-900 dark:text-purple-300">
                  অমীমাংসিত দ্বন্দ্ব ({toBn(conflicts.length)})
                </h3>
                <ul className="space-y-2">
                  {conflicts.map((c) => (
                    <li
                      key={c.id}
                      className="p-3 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/25 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-gray-900 dark:text-slate-100 truncate">
                          {ENTITY_LABELS[c.entity] ?? c.entity} • {c.fieldPath}
                        </p>
                        <p className="text-xs text-gray-700 dark:text-slate-300 truncate">
                          লোকাল: {JSON.stringify(c.localValue)} | সার্ভার:{" "}
                          {JSON.stringify(c.remoteValue)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveConflict(c)}
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-purple-700 text-white text-xs font-semibold hover:bg-purple-800"
                      >
                        সমাধান করুন
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Dead-Letter Poison Items */}
            <section
              aria-label="ডেড-লেটার তালিকা"
              className="space-y-2 border-t border-gray-200 dark:border-slate-800 pt-3"
            >
              <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700 dark:text-slate-300">
                ডেড-লেটার আইটেম ({toBn(deadItems.length)})
              </h3>
              {deadItems.length === 0 ? (
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  কোনো ডেড-লেটার আইটেম নেই।
                </p>
              ) : (
                <ul className="space-y-2">
                  {deadItems.map((item) => (
                    <li
                      key={item.opId}
                      className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/25 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 dark:text-slate-100 truncate">
                            {ENTITY_LABELS[item.entity] ?? item.entity} (
                            {item.entityId})
                          </p>
                          <p className="text-xs text-rose-800 dark:text-rose-300 break-words">
                            {item.lastError ?? "অজানা ত্রুটি"} • চেষ্টা:{" "}
                            {toBn(item.attempts)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction === `replay:${item.opId}`}
                          onClick={() => void handleReplay(item.opId)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 disabled:opacity-50"
                        >
                          রিপ্লে করুন
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {exportedPreview && (
                <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-xs overflow-x-auto max-h-36">
                  {exportedPreview}
                </pre>
              )}
            </section>
          </div>
        </div>
      </div>

      {activeConflict && (
        <ConflictResolverDialog
          isOpen
          onClose={() => setActiveConflict(null)}
          entityNameBn={`${ENTITY_LABELS[activeConflict.entity] ?? activeConflict.entity} (${activeConflict.entityId})`}
          fieldLabelBn={activeConflict.fieldPath}
          localVersion={{
            authorBn: "লোকাল সংস্করণ",
            timestampBn: activeConflict.createdAt.slice(0, 16),
            value: formatConflictValue(activeConflict.localValue),
          }}
          remoteVersion={{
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
}
