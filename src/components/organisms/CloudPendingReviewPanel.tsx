import { useState } from "react";
import { useCloudPendingReviews } from "../../hooks/useCloudPendingReviews";
import { ENTITY_LABEL_BN, ROLE_LABEL_BN } from "../../lib/adminSyncReview";
import { toBn } from "../../lib/numerals";
import { CheckIcon, ShieldCheckIcon, TrashIcon } from "../atoms";

export interface CloudPendingReviewPanelProps {
  /** School ID to scope to, or null/undefined for Central Admin (all schools). */
  readonly schoolId?: string | null | undefined;
  /** Show school name badge on each card (useful in Central Admin Cockpit). */
  readonly showSchoolBadge?: boolean | undefined;
  /** Optional callback invoked after approve/reject succeeds so parent can refresh telemetry. */
  readonly onReviewed?: (() => void | Promise<void>) | undefined;
}

function formatBdTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("bn-BD", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function CloudPendingReviewPanel({
  schoolId = null,
  showSchoolBadge = false,
  onReviewed,
}: CloudPendingReviewPanelProps) {
  const { items, loading, refresh, approve, reject } =
    useCloudPendingReviews(schoolId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const handleApprove = async (ids: readonly string[]) => {
    if (ids.length === 0) return;
    const isBatch = ids.length > 1;
    if (isBatch) setBatchBusy(true);
    else setBusyId(ids[0] ?? null);
    setFeedback(null);
    try {
      const res = await approve(ids);
      if (res.approved > 0) {
        setFeedback({
          tone: "success",
          text: `${toBn(res.approved)}টি শিক্ষক ডেটা অনুমোদিত হয়ে ক্লাউডে সিঙ্ক হয়েছে।`,
        });
      } else if (res.failed.length > 0) {
        const firstErr = res.failed[0]?.error ?? "সিঙ্ক ব্যর্থ হয়েছে";
        setFeedback({
          tone: "error",
          text: firstErr.includes("SCHOOL_SYNC_NOT_APPROVED")
            ? "বিদ্যালয়ের ক্লাউড সিঙ্ক এখনো সেন্ট্রাল অ্যাডমিন কর্তৃক অনুমোদিত হয়নি।"
            : `অনুমোদন ব্যর্থ: ${firstErr}`,
        });
      }
      await onReviewed?.();
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "অনুমোদন ব্যর্থ হয়েছে।",
      });
    } finally {
      setBatchBusy(false);
      setBusyId(null);
    }
  };

  const handleReject = async (ids: readonly string[]) => {
    if (ids.length === 0) return;
    setBusyId(ids[0] ?? null);
    setFeedback(null);
    try {
      const res = await reject(ids);
      if (res.rejected > 0) {
        setFeedback({
          tone: "success",
          text: `${toBn(res.rejected)}টি প্রস্তাবিত ডেটা বাতিল করা হয়েছে।`,
        });
      }
      await onReviewed?.();
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "বাতিল করা যায়নি।",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <ShieldCheckIcon
              size={18}
              className="text-bd-green-700 dark:text-emerald-400 shrink-0"
            />
            <h2 className="text-sm sm:text-base font-heading font-bold text-text-primary">
              শিক্ষকদের ক্লাউড অনুমোদন কিউ ({toBn(items.length)})
            </h2>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            প্রধান শিক্ষক ও সহকারী শিক্ষকরা নিজেদের ফোন থেকে যে ডেটা ইনপুট দেবেন,
            সেগুলো এখানে জমা হবে। অনুমোদন করলেই ক্লাউডে সিঙ্ক হয়ে সেন্ট্রাল অ্যাডমিনে
            প্রদর্শিত হবে।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || batchBusy}
            onClick={() => void refresh()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold text-text-primary hover:bg-surface-muted dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {loading ? "লোড হচ্ছে..." : "রিফ্রেশ"}
          </button>
          {items.length > 0 && (
            <button
              type="button"
              disabled={batchBusy || busyId !== null}
              onClick={() => void handleApprove(items.map((i) => i.id))}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-bd-green-600 text-white text-xs font-heading font-bold hover:bg-bd-green-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckIcon size={14} />
              <span>
                {batchBusy
                  ? "সিঙ্ক হচ্ছে..."
                  : `সব অনুমোদন ও সিঙ্ক (${toBn(items.length)})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
            feedback.tone === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-bd-green-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!loading && items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-subtle dark:border-slate-800 p-4 text-center text-xs text-text-secondary">
          এই মুহূর্তে শিক্ষকদের কোনো ডেটা অনুমোদনের অপেক্ষায় নেই।
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const isBusy = batchBusy || busyId === item.id;
            const roleLabel =
              ROLE_LABEL_BN[
                item.submitted_by_role as keyof typeof ROLE_LABEL_BN
              ] ?? item.submitted_by_role;
            const entityLabel = ENTITY_LABEL_BN[item.entity] ?? item.entity;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-950/60 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {showSchoolBadge && (
                      <span className="text-micro px-2 py-0.5 rounded-md bg-bd-green-50 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300 font-semibold">
                        {item.school_name}
                      </span>
                    )}
                    <span className="text-micro px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 font-semibold">
                      {entityLabel}
                    </span>
                    <span className="text-micro px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-semibold">
                      {roleLabel}
                    </span>
                    <span className="text-micro text-text-secondary">
                      {formatBdTime(item.created_at)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-text-primary break-words">
                    {item.summary ||
                      `${entityLabel} হালনাগাদ (${item.entity_id})`}
                  </p>
                  <p className="text-micro text-text-secondary break-all">
                    জমাদানকারী:{" "}
                    {item.submitted_by_name || item.submitted_by_email}
                    {item.submitted_by_email
                      ? ` (${item.submitted_by_email})`
                      : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleApprove([item.id])}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-bd-green-600 text-white text-xs font-bold hover:bg-bd-green-700 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckIcon size={14} />
                    <span>অনুমোদন ও সিঙ্ক</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleReject([item.id])}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <TrashIcon size={14} />
                    <span>বাতিল</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
