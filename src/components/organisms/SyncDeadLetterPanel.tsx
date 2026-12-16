import type { SyncConflictRecord, SyncOutboxRecord } from "../../domain";
import { toBn } from "../../lib/numerals";
import { Button } from "../atoms";

export const SYNC_ENTITY_LABELS: Record<string, string> = {
  student: "শিক্ষার্থী",
  marks: "নম্বর",
  attendance: "উপস্থিতি",
  fln: "এফএলএন",
  mtr: "এমটিআর",
  school: "বিদ্যালয় সেটিংস",
  grading_scale: "গ্রেড স্কেল",
  classes: "শ্রেণি কনফিগ",
  user: "ব্যবহারকারী",
  batch_import: "ব্যাচ ইমপোর্ট / ব্যাকআপ",
};

export interface SyncDeadLetterPanelProps {
  readonly conflicts: readonly SyncConflictRecord[];
  readonly deadItems: readonly SyncOutboxRecord[];
  readonly busyAction: string | null;
  readonly exportedPreview: string | null;
  readonly onResolveClick: (conflict: SyncConflictRecord) => void;
  readonly onReplayDead: (opId: string) => void;
}

/**
 * Unresolved conflicts & dead-letter poison-message list section inside SyncStatusModal.
 */
export function SyncDeadLetterPanel({
  conflicts,
  deadItems,
  busyAction,
  exportedPreview,
  onResolveClick,
  onReplayDead,
}: SyncDeadLetterPanelProps) {
  return (
    <>
      {conflicts.length > 0 && (
        <section
          aria-label="অমীমাংসিত দ্বন্দ্ব"
          className="space-y-2 border-t border-border pt-3"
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
                  <p className="text-xs font-bold text-text-primary truncate">
                    {SYNC_ENTITY_LABELS[c.entity] ?? c.entity} • {c.fieldPath}
                  </p>
                  <p className="text-xs text-text-secondary truncate">
                    লোকাল: {JSON.stringify(c.localValue)} | সার্ভার:{" "}
                    {JSON.stringify(c.remoteValue)}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => onResolveClick(c)}
                  className="bg-purple-700 hover:bg-purple-800 text-white shrink-0"
                >
                  সমাধান করুন
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-label="ডেড-লেটার তালিকা"
        className="space-y-2 border-t border-border pt-3"
      >
        <h3 className="text-xs font-bold uppercase tracking-wide text-text-secondary">
          ডেড-লেটার আইটেম ({toBn(deadItems.length)})
        </h3>
        {deadItems.length === 0 ? (
          <p className="text-xs text-text-secondary">
            কোনো ডেড-লেটার আইটেম নেই।
          </p>
        ) : (
          <ul className="space-y-2">
            {deadItems.map((item) => (
              <li
                key={item.opId}
                className="p-3 rounded-xl border border-danger/30 bg-danger-subtle space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-text-primary truncate">
                      {SYNC_ENTITY_LABELS[item.entity] ?? item.entity} (
                      {item.entityId})
                    </p>
                    <p className="text-xs text-danger break-words">
                      {item.lastError ?? "অজানা ত্রুটি"} • চেষ্টা:{" "}
                      {toBn(item.attempts)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busyAction === `replay:${item.opId}`}
                    onClick={() => onReplayDead(item.opId)}
                    className="shrink-0"
                  >
                    রিপ্লে করুন
                  </Button>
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
    </>
  );
}
