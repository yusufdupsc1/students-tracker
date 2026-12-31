import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { OutboxCounts, SyncRuntimeState } from "../../hooks/useSyncStatus";
import { downloadBackup, getBackupFreshness } from "../../lib/backup";
import { toBn } from "../../lib/numerals";
import { ShieldCheckIcon, UserPlusIcon } from "../atoms";

export interface AdminJarvisHudProps {
  readonly schoolName: string;
  readonly adminName: string;
  readonly adminEmail: string;
  readonly counts: OutboxCounts;
  readonly runtime: SyncRuntimeState;
  readonly studentCount: number;
  readonly classCount: number;
  readonly userCount: number;
  readonly pendingUserCount: number;
  readonly onOpenCreateUser: () => void;
  readonly onJumpToReviewQueue: () => void;
  readonly onSignOut: () => void;
}

function formatBengaliClock(now: Date): string {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return toBn(`${hh}:${mm}:${ss}`);
}

/**
 * JARVIS-style live telemetry command HUD for the Admin Cockpit.
 */
export function AdminJarvisHud({
  schoolName,
  adminName,
  adminEmail,
  counts,
  runtime,
  studentCount,
  classCount,
  userCount,
  pendingUserCount,
  onOpenCreateUser,
  onJumpToReviewQueue,
  onSignOut,
}: AdminJarvisHudProps) {
  const [clock, setClock] = useState(() => formatBengaliClock(new Date()));
  const [freshness, setFreshness] = useState(() => getBackupFreshness());
  const [backupBusy, setBackupBusy] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatBengaliClock(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const totalPendingReview = counts.pending + counts.inflight + counts.failed;

  async function handleInstantBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      await downloadBackup();
      setFreshness(getBackupFreshness());
    } finally {
      setBackupBusy(false);
    }
  }

  return (
    <section
      aria-label="বিদ্যালয় অ্যাডমিন প্যানেল"
      className="relative overflow-hidden rounded-3xl border border-emerald-500/30 dark:border-emerald-500/40 bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-slate-100 p-4 sm:p-6 shadow-xl"
    >
      {/* Subtle HUD telemetry grid glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl"
      />

      {/* Top HUD Status Bar */}
      <div className="relative flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-slate-800/90">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-micro font-extrabold tracking-wide text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            বিদ্যালয় অ্যাডমিন • সিস্টেম স্ট্যাটাস
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-micro font-bold text-cyan-200">
            <ShieldCheckIcon size={13} />
            অ্যাডমিন-অনলি সিঙ্ক লক সক্রিয়
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-sans text-emerald-300 tabular-nums">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 border text-micro font-sans font-bold ${
              runtime.online
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-amber-400/50 bg-amber-500/15 text-amber-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                runtime.online ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {runtime.online
              ? runtime.realtimeConnected
                ? "অনলাইন • লাইভ স্ট্রিম"
                : "অনলাইন"
              : "অফলাইন মোড"}
          </span>
          <span className="rounded-lg bg-slate-900/90 border border-slate-700/80 px-2.5 py-1 text-xs font-bold text-cyan-200">
            {clock}
          </span>
        </div>
      </div>

      {/* Main Title & Identity Row */}
      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4 py-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-white leading-snug break-words">
            বিদ্যালয় অ্যাডমিন ড্যাশবোর্ড
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 break-words">
            {schoolName} • {adminName} ({adminEmail})
          </p>
        </div>

        {/* Quick Ops Dock */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onJumpToReviewQueue}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-colors shadow-sm ${
              totalPendingReview > 0
                ? "bg-amber-400 hover:bg-amber-300 text-slate-950"
                : "bg-emerald-600 hover:bg-emerald-500 text-white"
            }`}
          >
            <span>সিঙ্ক রিভিউ কিউ</span>
            <span className="rounded-full bg-slate-950/20 px-2 py-0.5 text-micro font-extrabold tabular-nums">
              {toBn(totalPendingReview)}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenCreateUser}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors"
          >
            <UserPlusIcon size={16} />
            <span>নতুন ব্যবহারকারী</span>
          </button>

          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleInstantBackup()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-100 px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors disabled:opacity-60"
          >
            <span>{backupBusy ? "ব্যাকআপ হচ্ছে…" : "তাৎক্ষণিক ব্যাকআপ"}</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors"
          >
            সাইন আউট
          </button>
        </div>
      </div>

      {/* 6-Tile Telemetry Matrix */}
      <div className="relative grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-1">
        <div
          className={`rounded-2xl border p-3 ${
            totalPendingReview > 0
              ? "border-amber-400/50 bg-amber-500/15"
              : "border-slate-800 bg-slate-900/80"
          }`}
        >
          <p className="text-micro font-semibold text-slate-300">
            রিভিউ ও সিঙ্ক কিউ
          </p>
          <p
            className={`text-xl font-extrabold tabular-nums mt-0.5 ${
              totalPendingReview > 0 ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {toBn(totalPendingReview)}
          </p>
          <p className="text-micro text-slate-400 mt-0.5 truncate">
            {totalPendingReview > 0 ? "যাচাইয়ের অপেক্ষায়" : "সব সিঙ্কড ✓"}
          </p>
        </div>

        <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/30 p-3">
          <p className="text-micro font-semibold text-cyan-200">সিঙ্ক পলিসি</p>
          <p className="text-sm font-extrabold text-white mt-1 leading-snug">
            অ্যাডমিন লক
          </p>
          <p className="text-micro text-cyan-300 mt-0.5 leading-snug">
            শুধু অ্যাডমিন পুশ
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-micro font-semibold text-slate-300">
            মোট শিক্ষার্থী
          </p>
          <p className="text-xl font-extrabold text-white tabular-nums mt-0.5">
            {toBn(studentCount)}
          </p>
          <p className="text-micro text-slate-400 mt-0.5">
            {toBn(classCount)}টি শ্রেণি
          </p>
        </div>

        <div
          className={`rounded-2xl border p-3 ${
            pendingUserCount > 0
              ? "border-rose-400/50 bg-rose-500/15"
              : "border-slate-800 bg-slate-900/80"
          }`}
        >
          <p className="text-micro font-semibold text-slate-300">
            টিম ও ব্যবহারকারী
          </p>
          <p className="text-xl font-extrabold text-white tabular-nums mt-0.5">
            {toBn(userCount)}
          </p>
          <p
            className={`text-micro mt-0.5 ${
              pendingUserCount > 0
                ? "text-rose-200 font-bold"
                : "text-emerald-300"
            }`}
          >
            {pendingUserCount > 0
              ? `${toBn(pendingUserCount)}টি আবেদন অপেক্ষমাণ`
              : "সবাই অনুমোদিত"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-micro font-semibold text-slate-300">
            ব্যাকআপ স্বাস্থ্য
          </p>
          <p
            className={`text-xs sm:text-sm font-extrabold mt-1 leading-snug ${
              freshness.needsBackup ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {freshness.needsBackup ? "ব্যাকআপ দরকার" : "নিরাপদ ✓"}
          </p>
          <p className="text-micro text-slate-400 mt-0.5 leading-snug">
            {toBn(freshness.message)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3 flex flex-col justify-between">
          <p className="text-micro font-semibold text-slate-300">
            দ্রুত নেভিগেশন
          </p>
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <Link
              to="/app/search"
              className="rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-micro font-bold text-slate-200 transition-colors"
            >
              অনুসন্ধান
            </Link>
            <Link
              to="/app/settings"
              className="rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-micro font-bold text-slate-200 transition-colors"
            >
              সেটিংস
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
