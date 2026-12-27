import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckIcon, ShieldCheckIcon, TrashIcon } from "../atoms";
import { clearBrowserCachePreservingData } from "../../lib/factoryReset";
import { downloadBackup, getBackupFreshness } from "../../lib/backup";
import { toBn } from "../../lib/numerals";

export interface StorageSummary {
  usage: number;
  quota: number;
  persisted: boolean;
}

interface SettingsDangerStorageCardProps {
  storage: StorageSummary | null;
  storageWarning: string | null;
  studentCount: number;
  flnPhaseCount: number;
  mtrRecordCount: number;
  snapshotCount: number;
  canResetSchool: boolean;
  resetInFlight: boolean;
  onOpenResetDialog: () => void;
}

export function SettingsDangerStorageCard({
  storage,
  storageWarning,
  studentCount,
  flnPhaseCount,
  mtrRecordCount,
  snapshotCount,
  canResetSchool,
  resetInFlight,
  onOpenResetDialog,
}: SettingsDangerStorageCardProps) {
  const [freshness, setFreshness] = useState(() => getBackupFreshness());
  const [backupBusy, setBackupBusy] = useState(false);

  async function handleQuickBackup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      await downloadBackup();
      setFreshness(getBackupFreshness());
    } finally {
      setBackupBusy(false);
    }
  }

  const usagePercent =
    storage && storage.quota > 0
      ? Math.min(100, Math.round((storage.usage / storage.quota) * 100))
      : 0;

  const usageBarColor =
    usagePercent >= 85
      ? "bg-rose-600 dark:bg-rose-500"
      : usagePercent >= 65
        ? "bg-amber-500 dark:bg-amber-400"
        : "bg-emerald-600 dark:bg-emerald-500";

  return (
    <>
      {/* Storage health, backup freshness & record counts */}
      <section className="glass-card p-4 sm:p-6 border border-emerald-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-soft">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center text-emerald-800 dark:text-emerald-400 shrink-0">
            <ShieldCheckIcon size={18} />
          </div>
          <h2 className="text-lg font-heading font-bold text-gray-950 dark:text-slate-100">
            স্টোরেজ স্বাস্থ্য ও ব্যাকআপ অবস্থা
          </h2>
        </div>

        {/* Backup freshness row */}
        <div
          className={`rounded-xl border p-3.5 mb-4 ${
            freshness.needsBackup
              ? "border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30"
              : "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ব্যাকআপ স্বাস্থ্য
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                freshness.needsBackup
                  ? "bg-amber-200/80 text-amber-950 dark:bg-amber-900/70 dark:text-amber-200"
                  : "bg-emerald-200/80 text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-200"
              }`}
            >
              {freshness.needsBackup ? (
                "ব্যাকআপ প্রয়োজন"
              ) : (
                <>
                  নিরাপদ <CheckIcon size={12} />
                </>
              )}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-medium mb-3">
            {toBn(freshness.message)}
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleQuickBackup()}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-lg bg-bd-green-700 hover:bg-bd-green-800 text-white px-4 py-2 text-sm font-bold transition-colors shadow-sm disabled:opacity-60"
            >
              {backupBusy ? "ব্যাকআপ তৈরি হচ্ছে..." : "এখনই ব্যাকআপ নিন"}
            </button>
            <Link
              to="/app/import"
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 px-4 py-2 text-sm font-semibold transition-colors"
            >
              সব ব্যাকআপ অপশন →
            </Link>
          </div>
        </div>

        {storage === null ? (
          <p className="text-sm text-slate-700 dark:text-slate-400 font-medium">
            স্টোরেজ তথ্য উপলব্ধ নয়।
          </p>
        ) : (
          <div className="text-sm space-y-2.5 text-slate-700 dark:text-slate-300">
            <div>
              স্থায়ী স্টোরেজ:{" "}
              {storage.persisted ? (
                <span className="text-bd-green-700 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                  অনুমোদিত (Granted) <CheckIcon size={12} />
                </span>
              ) : (
                <span className="text-amber-950 dark:text-amber-300 font-bold">
                  সাধারণ (Best-effort — চাপে ডেটা মুছে যেতে পারে)
                </span>
              )}
            </div>
            {storageWarning && (
              <p className="text-xs text-amber-950 dark:text-amber-300 font-semibold">
                {storageWarning}
              </p>
            )}
            {storage.quota > 0 && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-300 font-medium">
                  <span>
                    ব্যবহার: {toBn((storage.usage / 1048576).toFixed(2))} MB /
                    মোট {toBn((storage.quota / 1048576).toFixed(0))} MB
                  </span>
                  <span className="text-xs font-bold tabular-nums">
                    {toBn(usagePercent)}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={usagePercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="স্টোরেজ ব্যবহার"
                  className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all ${usageBarColor}`}
                    style={{
                      width: `${usagePercent}%`,
                      minWidth: storage.usage > 0 ? "4px" : "0px",
                    }}
                  />
                </div>
              </div>
            )}
            <div className="text-slate-700 dark:text-slate-300 font-medium">
              রেকর্ড: শিক্ষার্থী {toBn(studentCount)} • FLN ফেজ{" "}
              {toBn(flnPhaseCount)} • MTR {toBn(mtrRecordCount)} • স্ন্যাপশট{" "}
              {toBn(snapshotCount)}
            </div>
          </div>
        )}
      </section>

      {/* Browser Cache Refresh — safe, preserves all user data */}
      <section className="glass-card p-4 sm:p-6 border border-sky-200 dark:border-sky-800/50 bg-sky-50/30 dark:bg-sky-950/20">
        <h2 className="text-lg font-heading font-semibold mb-2 text-sky-900 dark:text-sky-200">
          ব্রাউজার ক্যাশ পরিষ্কার ও অ্যাপ রিফ্রেশ
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium mb-4 leading-relaxed">
          নতুন আপডেট না দেখা গেলে বা পুরনো ক্যাশ আটকে থাকলে এই বাটন চাপুন।{" "}
          <b>IndexedDB-এর কোনো শিক্ষার্থী বা নম্বর মুছবে না</b> — শুধু পুরনো ব্রাউজার
          ক্যাশ ও সার্ভিস ওয়ার্কার পরিষ্কার করে নতুন সংস্করণ লোড হবে।
        </p>
        <button
          type="button"
          onClick={() =>
            void (async () => {
              await clearBrowserCachePreservingData();
              window.location.reload();
            })()
          }
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white px-5 py-2.5 text-sm font-bold transition-colors shadow-sm"
        >
          <span>ব্রাউজার ক্যাশ পরিষ্কার ও রিফ্রেশ করুন</span>
        </button>
      </section>

      {/* Factory Reset — local lite DB */}
      <section className="glass-card p-4 sm:p-6 border-2 border-bd-red-200 dark:border-rose-900/40 bg-bd-red-50/30 dark:bg-rose-950/20">
        <h2 className="text-lg font-heading font-semibold mb-2 text-bd-red-700 dark:text-rose-400">
          ডেঞ্জার জোন — সব ডেটা রিসেট
        </h2>
        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium mb-4">
          এই বাটন চাপলে <b>IndexedDB + LocalStorage</b> এর সব ডেটা (স্কুল,
          শিক্ষার্থী, ইউজার, সেশন) মুছে যাবে এবং ব্রাউজার রিফ্রেশ হয়ে আবার{" "}
          <b>নতুন করে সাইন আপ</b> করতে হবে। Vercel এ deploy এর পর নতুন ইউজাররা
          এখান থেকেই শুরু করবে — কোনো ইমেইল ভেরিফিকেশন লাগে না।
        </p>
        <div className="flex flex-wrap flex-col sm:flex-row gap-3">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleQuickBackup()}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-lg border-2 border-bd-green-600 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 px-5 py-2.5 text-sm font-bold hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-colors disabled:opacity-60"
          >
            ⤓ আগে ব্যাকআপ ডাউনলোড করুন (সুপারিশকৃত)
          </button>
          {canResetSchool && (
            <button
              type="button"
              disabled={resetInFlight}
              onClick={onOpenResetDialog}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-bd-red-600 text-white px-5 py-2.5 text-sm font-bold hover:bg-bd-red-700 transition-colors shadow-sm disabled:opacity-50"
            >
              <TrashIcon size={16} />
              <span>সব ডেটা মুছে ফেলুন (Factory Reset)</span>
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-slate-700 dark:text-slate-400 font-medium">
          টিপস: নতুন ইউজার ইমেইল + পাসওয়ার্ড (৬ অক্ষর) দিয়ে সাইন আপ করবে → তাৎক্ষণিক
          লগইন → কোনো ইমেইল ভেরিফিকেশন নেই।
        </p>
      </section>
    </>
  );
}
