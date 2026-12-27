import { useMemo, useState } from "react";
import type { Role } from "../../auth/policy";
import type { SyncEntity, SyncOutboxRecord } from "../../domain";
import type {
  SyncDrainSummary,
  SyncRuntimeState,
} from "../../hooks/useSyncStatus";
import {
  buildDiffRows,
  ENTITY_LABEL_BN,
  ROLE_LABEL_BN,
  summarizeOutboxItem,
} from "../../lib/adminSyncReview";
import { bnToEn, toBn } from "../../lib/numerals";
import type { ClassConfig } from "../../types";
import { CheckIcon, ShieldCheckIcon, TrashIcon } from "../atoms";

export interface SyncReviewUser {
  readonly id: string;
  readonly fullName: string;
  readonly role: Role;
}

export interface AdminSyncReviewQueueProps {
  readonly outboxItems: readonly SyncOutboxRecord[];
  readonly users: readonly SyncReviewUser[];
  readonly classes: readonly ClassConfig[];
  readonly runtime: SyncRuntimeState;
  readonly onSyncSelected: (
    opIds: readonly string[],
  ) => Promise<SyncDrainSummary | null>;
  readonly onDiscardSelected: (opIds: readonly string[]) => Promise<number>;
}

/**
 * Selective Review & Admin Sync Console:
 * Lets Admin inspect every Head Teacher / Teacher data entry, check field diffs,
 * select specific records, and selectively push or discard them.
 */
export function AdminSyncReviewQueue({
  outboxItems,
  users,
  classes,
  runtime,
  onSyncSelected,
  onDiscardSelected,
}: AdminSyncReviewQueueProps) {
  const [entityFilter, setEntityFilter] = useState<"all" | SyncEntity>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [syncBusy, setSyncBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const userById = useMemo(() => {
    const map = new Map<string, SyncReviewUser>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const classMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of classes) map.set(c.id, c.name);
    return map;
  }, [classes]);

  const reviewableItems = useMemo(
    () =>
      [...outboxItems].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [outboxItems],
  );

  const entityCounts = useMemo(() => {
    const counts: Partial<Record<SyncEntity, number>> = {};
    for (const item of reviewableItems) {
      counts[item.entity] = (counts[item.entity] ?? 0) + 1;
    }
    return counts;
  }, [reviewableItems]);

  const filteredItems = useMemo(() => {
    const q = bnToEn(searchQuery).trim().toLowerCase();
    return reviewableItems.filter((item) => {
      if (entityFilter !== "all" && item.entity !== entityFilter) return false;
      const author = userById.get(item.actorId);
      if (roleFilter !== "all") {
        if (!author || author.role !== roleFilter) return false;
      }
      if (!q) return true;
      const summary = summarizeOutboxItem(item, classMap).toLowerCase();
      const authorName = (author?.fullName ?? "").toLowerCase();
      return (
        summary.includes(q) ||
        authorName.includes(q) ||
        item.entityId.toLowerCase().includes(q)
      );
    });
  }, [
    reviewableItems,
    entityFilter,
    roleFilter,
    searchQuery,
    userById,
    classMap,
  ]);

  const activeSelectedIds = useMemo(() => {
    const existing = new Set(reviewableItems.map((i) => i.opId));
    const pruned = new Set<string>();
    for (const id of selectedIds) {
      if (existing.has(id)) pruned.add(id);
    }
    return pruned;
  }, [selectedIds, reviewableItems]);

  const allVisibleSelected =
    filteredItems.length > 0 &&
    filteredItems.every((i) => activeSelectedIds.has(i.opId));

  const toggleItem = (opId: string) => {
    setConfirmDiscard(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(opId)) next.delete(opId);
      else next.add(opId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setConfirmDiscard(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of filteredItems) next.delete(item.opId);
      } else {
        for (const item of filteredItems) next.add(item.opId);
      }
      return next;
    });
  };

  const toggleExpand = (opId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(opId)) next.delete(opId);
      else next.add(opId);
      return next;
    });
  };

  const handleRunSelectiveSync = async () => {
    const ids = Array.from(activeSelectedIds);
    if (ids.length === 0 || syncBusy) return;
    setSyncBusy(true);
    setConfirmDiscard(false);
    setFeedback(null);
    try {
      const summary = await onSyncSelected(ids);
      if (!summary) {
        setFeedback({
          tone: "error",
          text: "সিঙ্ক শুরু করা যায়নি। অনুগ্রহ করে অ্যাডমিন হিসেবে লগইন যাচাই করুন।",
        });
      } else if (summary.status === "offline") {
        setFeedback({
          tone: "warning",
          text: "ইন্টারনেট সংযোগ নেই — অনলাইনে এসে পুনরায় নির্বাচিত ডেটা সিঙ্ক করুন।",
        });
      } else if (summary.status === "unconfigured") {
        setFeedback({
          tone: "warning",
          text: "ক্লাউড সেশন সক্রিয় নয় — অনলাইনে পুনরায় লগইন করে সিঙ্ক করুন।",
        });
      } else {
        setSelectedIds(new Set());
        setFeedback({
          tone:
            summary.deadLettered > 0 || summary.conflictsQueued > 0
              ? "warning"
              : "success",
          text: `${toBn(summary.synced)}টি নির্বাচিত রেকর্ড ক্লাউডে সিঙ্ক হয়েছে${
            summary.conflictsQueued > 0
              ? ` (${toBn(summary.conflictsQueued)}টি দ্বন্দ্ব)`
              : ""
          } ✓`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error ? err.message : "নির্বাচিত ডেটা সিঙ্ক ব্যর্থ হয়েছে।",
      });
    } finally {
      setSyncBusy(false);
    }
  };

  const handleRunDiscard = async () => {
    const ids = Array.from(activeSelectedIds);
    if (ids.length === 0 || syncBusy) return;
    setSyncBusy(true);
    setFeedback(null);
    try {
      const removed = await onDiscardSelected(ids);
      setSelectedIds(new Set());
      setConfirmDiscard(false);
      setFeedback({
        tone: "warning",
        text: `${toBn(removed)}টি অপেক্ষমাণ রেকর্ড সিঙ্ক কিউ থেকে বাতিল করা হয়েছে।`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "বাতিল করতে সমস্যা হয়েছে।",
      });
    } finally {
      setSyncBusy(false);
    }
  };

  const entityChips: {
    id: "all" | SyncEntity;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "সব", count: reviewableItems.length },
    { id: "student", label: "শিক্ষার্থী", count: entityCounts.student ?? 0 },
    { id: "marks", label: "নম্বর", count: entityCounts.marks ?? 0 },
    {
      id: "attendance",
      label: "উপস্থিতি",
      count: entityCounts.attendance ?? 0,
    },
    { id: "fln", label: "FLN", count: entityCounts.fln ?? 0 },
    { id: "mtr", label: "MTR", count: entityCounts.mtr ?? 0 },
    { id: "school", label: "বিদ্যালয়", count: entityCounts.school ?? 0 },
  ];

  return (
    <section
      id="admin-sync-review-queue"
      aria-label="সিলেক্টিভ সিঙ্ক রিভিউ কিউ"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-emerald-50/80 via-white to-cyan-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/30">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 dark:text-slate-100">
                ডেটা যাচাই ও সিলেক্টিভ সিঙ্ক কন্ট্রোল
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700/70 px-2.5 py-0.5 text-micro font-bold text-emerald-900 dark:text-emerald-300">
                <ShieldCheckIcon size={12} />
                শুধুমাত্র অ্যাডমিন সিঙ্ক
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              প্রধান শিক্ষক ও শিক্ষকদের ইনপুট করা প্রতিটি ডেটা দেখে, যাচাই করে
              নির্বাচিতগুলো ক্লাউডে সিঙ্ক করুন।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={
                activeSelectedIds.size === 0 ||
                syncBusy ||
                !runtime.online ||
                !runtime.configured
              }
              onClick={() => void handleRunSelectiveSync()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white px-4 py-2 text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckIcon size={15} />
              <span>
                {syncBusy
                  ? "সিঙ্ক হচ্ছে…"
                  : `নির্বাচিত সিঙ্ক করুন (${toBn(activeSelectedIds.size)})`}
              </span>
            </button>

            {activeSelectedIds.size > 0 &&
              (!confirmDiscard ? (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => setConfirmDiscard(true)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-800 dark:text-rose-200 px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors disabled:opacity-50"
                >
                  <TrashIcon size={15} />
                  <span>বাতিল ({toBn(activeSelectedIds.size)})</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void handleRunDiscard()}
                    className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-bold transition-colors"
                  >
                    নিশ্চিত বাতিল
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    থাক
                  </button>
                </div>
              ))}
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold ${
              feedback.tone === "success"
                ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200"
                : feedback.tone === "warning"
                  ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-200"
                  : "border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Filters & Search */}
      <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800/80 space-y-3 bg-slate-50/70 dark:bg-slate-950/30">
        <div className="flex flex-wrap items-center gap-1.5">
          {entityChips.map((chip) => {
            const active = entityFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setEntityFilter(chip.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
                  active
                    ? "bg-bd-green-800 text-white border-bd-green-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-micro font-bold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {toBn(chip.count)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                disabled={filteredItems.length === 0}
                onChange={toggleSelectAllVisible}
                className="h-4 w-4 rounded accent-bd-green-700"
              />
              <span>সব নির্বাচন ({toBn(filteredItems.length)})</span>
            </label>

            <div className="relative inline-flex items-center">
              <select
                aria-label="ব্যবহারকারীর ভূমিকা ফিল্টার"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as "all" | Role)}
                className="appearance-none min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="all">সকল ভূমিকা</option>
                <option value="head_teacher">প্রধান শিক্ষক</option>
                <option value="teacher">শিক্ষক</option>
                <option value="admin">অ্যাডমিন</option>
              </select>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="শিক্ষার্থী, রোল বা শিক্ষকের নাম খুঁজুন…"
            aria-label="সিঙ্ক কিউ অনুসন্ধান"
            className="w-full sm:w-72 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Queue List */}
      <div className="p-4 sm:p-5">
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 py-8 px-4 text-center space-y-1.5">
            <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
              {reviewableItems.length === 0
                ? "কোনো অপেক্ষমাণ ডেটা নেই — সব ডেটা ক্লাউডের সাথে সিঙ্কড ✓"
                : "এই ফিল্টারে কোনো অপেক্ষমাণ রেকর্ড পাওয়া যায়নি।"}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              প্রধান শিক্ষক বা শিক্ষক নতুন ডেটা ইনপুট করলে এখানে রিভিউ ও সিলেক্টিভ
              সিঙ্কের জন্য তালিকাভুক্ত হবে।
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-0.5">
            {filteredItems.map((item) => {
              const checked = activeSelectedIds.has(item.opId);
              const expanded = expandedIds.has(item.opId);
              const author = userById.get(item.actorId);
              const authorLabel = author
                ? `${ROLE_LABEL_BN[author.role]}: ${author.fullName}`
                : `ইউজার (${item.actorId.slice(0, 8)})`;
              const summary = summarizeOutboxItem(item, classMap);
              const diffRows = expanded ? buildDiffRows(item) : [];

              return (
                <div
                  key={item.opId}
                  className={`rounded-2xl border transition-colors ${
                    checked
                      ? "border-emerald-500 dark:border-emerald-500/80 bg-emerald-50/50 dark:bg-emerald-950/25"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70"
                  }`}
                >
                  <div className="p-3 sm:p-3.5 flex items-start gap-2.5">
                    <label className="min-w-[40px] min-h-[40px] flex items-center justify-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(item.opId)}
                        aria-label={`নির্বাচন করুন: ${summary}`}
                        className="h-4 w-4 rounded accent-bd-green-700"
                      />
                    </label>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-micro font-bold">
                          {ENTITY_LABEL_BN[item.entity] ?? item.entity}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-micro font-bold ${
                            item.operation === "delete"
                              ? "bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200"
                              : "bg-sky-100 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200"
                          }`}
                        >
                          {item.operation === "delete"
                            ? "মুছে ফেলা"
                            : "ইনপুট / আপডেট"}
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 text-micro font-semibold">
                          {authorLabel}
                        </span>
                        {item.status !== "pending" && (
                          <span className="rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 px-2 py-0.5 text-micro font-bold">
                            {item.status === "dead" ? "ডেড-লেটার" : "পুনঃচেষ্টা"}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                        {summary}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          সময়:{" "}
                          {toBn(item.updatedAt.slice(0, 16).replace("T", " "))}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleExpand(item.opId)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold transition-colors"
                        >
                          {expanded ? "সংক্ষিপ্ত করুন ▲" : "বিস্তারিত যাচাই করুন ▼"}
                        </button>
                      </div>
                    </div>
                  </div>

                  {expanded && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 rounded-b-2xl">
                      {item.lastError && (
                        <p className="mb-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          ত্রুটি: {item.lastError}
                        </p>
                      )}
                      {diffRows.length === 0 ? (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          কোনো ক্ষেত্রগত পার্থক্য পাওয়া যায়নি।
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {diffRows.map((row) => (
                            <div
                              key={row.key}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 text-xs"
                            >
                              <p className="font-bold text-slate-700 dark:text-slate-300">
                                {row.label}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-micro">
                                {row.before !== "—" && (
                                  <>
                                    <span className="line-through text-slate-500 dark:text-slate-400 break-all">
                                      {row.before}
                                    </span>
                                    <span className="text-slate-400">→</span>
                                  </>
                                )}
                                <span className="font-bold text-emerald-800 dark:text-emerald-300 break-all">
                                  {row.after}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
