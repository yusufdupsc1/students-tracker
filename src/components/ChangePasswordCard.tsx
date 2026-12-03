import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { ShieldCheckIcon, AlertCircleIcon, CheckIcon } from "./Icons";

export function ChangePasswordCard() {
  const { profile, user, changePassword } = useAuth();
  const activeEmail = profile?.email || user?.email || "";

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!activeEmail) {
      setError("অ্যাকাউন্ট তথ্য পাওয়া যায়নি।");
      return;
    }
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("সব পাসওয়ার্ড ফিল্ড পূরণ করুন।");
      return;
    }
    if (newPassword.length < 6) {
      setError("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে।");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("নতুন পাসওয়ার্ড ও নিশ্চিত পাসওয়ার্ড মেলেনি।");
      return;
    }
    if (newPassword === currentPassword) {
      setError("নতুন পাসওয়ার্ড বর্তমান পাসওয়ার্ডের থেকে ভিন্ন হতে হবে।");
      return;
    }

    setBusy(true);
    try {
      await changePassword(activeEmail, currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("পাসওয়ার্ড পরিবর্তন সফল হয়েছে। নিরাপত্তার জন্য পুনরায় লগইন করুন।");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "পাসওয়ার্ড পরিবর্তন করতে সমস্যা হয়েছে।",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="change-password-heading"
      className="glass-card p-6 border border-emerald-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-soft"
    >
      <div className="flex items-center gap-2.5 mb-3">
        <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 flex items-center justify-center text-emerald-800 dark:text-emerald-400">
          <ShieldCheckIcon size={18} />
        </div>
        <div>
          <h2
            id="change-password-heading"
            className="text-lg font-heading font-semibold text-bd-green-900 dark:text-emerald-400"
          >
            পাসওয়ার্ড পরিবর্তন
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-400 font-medium">
            পাসওয়ার্ড পরিবর্তন করলে সক্রিয় সেশন স্বয়ংক্রিয়ভাবে বাতিল হয়ে পুনরায় লগইন
            চাইবে
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 px-3.5 py-2.5 text-xs sm:text-sm flex items-center gap-2"
        >
          <AlertCircleIcon size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 px-3.5 py-2.5 text-xs sm:text-sm flex items-center gap-2"
        >
          <CheckIcon size={15} className="shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
      >
        <label className="block">
          <span className="text-xs sm:text-sm font-medium text-gray-700 dark:text-slate-300">
            বর্তমান পাসওয়ার্ড
          </span>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            className="glass-input mt-1.5"
            placeholder="••••••••"
          />
        </label>
        <label className="block">
          <span className="text-xs sm:text-sm font-medium text-gray-700 dark:text-slate-300">
            নতুন পাসওয়ার্ড
          </span>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            className="glass-input mt-1.5"
            placeholder="কমপক্ষে ৬ অক্ষর"
          />
        </label>
        <label className="block">
          <span className="text-xs sm:text-sm font-medium text-gray-700 dark:text-slate-300">
            নতুন পাসওয়ার্ড নিশ্চিত করুন
          </span>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            className="glass-input mt-1.5"
            placeholder="পুনরায় লিখুন"
          />
        </label>
        <div className="md:col-span-3 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="w-full sm:w-auto inline-flex items-center justify-center rounded-lg bg-bd-green-800 hover:bg-bd-green-900 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold transition-colors shadow-sm"
          >
            {busy ? "আপডেট হচ্ছে…" : "পাসওয়ার্ড আপডেট করুন"}
          </button>
        </div>
      </form>
    </section>
  );
}
