import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useState } from "react";
import {
  ALL_ACCESS_PRIVILEGES,
  DEFAULT_ROLE_PRIVILEGES,
  getEffectivePrivileges,
  type AccessPrivilege,
  type Role,
} from "../../auth/policy";
export interface AdminEditableUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: Role;
  readonly approved?: boolean | undefined;
  readonly assignedClassIds?: number[] | "all" | undefined;
  readonly customPrivileges?: AccessPrivilege[] | undefined;
  readonly version?: number | undefined;
}
import { CLASS_LIST, CLASS_NAMES } from "../../lib/classes";
import { toBn } from "../../lib/numerals";
import { CloseIcon, CheckCircleIcon, CopyIcon } from "../atoms";

export interface AdminUserFormPayload {
  readonly email: string;
  readonly fullName: string;
  readonly password: string;
  readonly role: Role;
  readonly assignedClassIds: number[] | "all";
  readonly customPrivileges: AccessPrivilege[];
  readonly approved: boolean;
  readonly schoolId?: string | undefined;
}

export interface AdminUserModalProps {
  readonly mode: "create" | "edit";
  readonly initialUser?: AdminEditableUser | undefined;
  readonly schoolOptions?:
    readonly { readonly id: string; readonly name: string }[] | undefined;
  readonly initialSchoolId?: string | undefined;
  readonly isSaving: boolean;
  readonly error: string | null;
  readonly isLastApprovedAdmin?: boolean | undefined;
  readonly onClose: () => void;
  readonly onSubmit: (payload: AdminUserFormPayload) => Promise<void> | void;
}

const ROLE_OPTIONS: readonly { value: Role; label: string; hint: string }[] = [
  {
    value: "admin",
    label: "অ্যাডমিন",
    hint: "ব্যবহারকারী ও সম্পূর্ণ সিস্টেম নিয়ন্ত্রণ",
  },
  {
    value: "head_teacher",
    label: "প্রধান শিক্ষক",
    hint: "সব শ্রেণি, সেটিংস, রিপোর্ট ও অডিট",
  },
  {
    value: "teacher",
    label: "শিক্ষক",
    hint: "নির্ধারিত শ্রেণির নম্বর, হাজিরা, FLN ও MTR",
  },
  {
    value: "viewer",
    label: "দর্শক",
    hint: "শুধুমাত্র প্রতিবেদন ও তথ্য পর্যবেক্ষণ",
  },
];

function generateStrongPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*!";
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return pool[arr[0]! % pool.length]!;
  };
  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
    pick(all),
    pick(all),
    pick(all),
    pick(all),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const j = arr[0]! % (i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join("");
}

export function AdminUserModal({
  mode,
  initialUser,
  schoolOptions,
  initialSchoolId,
  isSaving,
  error,
  isLastApprovedAdmin = false,
  onClose,
  onSubmit,
}: AdminUserModalProps) {
  useEscapeKey(onClose, !isSaving);
  const initialRole: Role = initialUser?.role ?? "teacher";
  const initialScopeAll =
    initialUser?.assignedClassIds === "all" ||
    (mode === "create" && initialRole !== "teacher") ||
    (initialUser &&
      initialUser.role !== "teacher" &&
      !Array.isArray(initialUser.assignedClassIds));

  const [fullName, setFullName] = useState(initialUser?.fullName ?? "");
  const [selectedSchoolId, setSelectedSchoolId] = useState(
    initialSchoolId ?? schoolOptions?.[0]?.id ?? "",
  );
  const [email, setEmail] = useState(initialUser?.email ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPwd, setCopiedPwd] = useState(false);
  const [role, setRole] = useState<Role>(initialRole);
  const [allClassesAccess, setAllClassesAccess] = useState<boolean>(
    Boolean(initialScopeAll),
  );
  const [selectedClasses, setSelectedClasses] = useState<number[]>(() =>
    Array.isArray(initialUser?.assignedClassIds)
      ? [...initialUser.assignedClassIds]
      : [1],
  );
  const [privileges, setPrivileges] = useState<AccessPrivilege[]>(() =>
    initialUser
      ? getEffectivePrivileges(initialUser.role, initialUser.customPrivileges)
      : [...DEFAULT_ROLE_PRIVILEGES[initialRole]],
  );
  const [approved, setApproved] = useState<boolean>(
    initialUser ? initialUser.approved !== false : true,
  );
  const [localError, setLocalError] = useState<string | null>(null);

  function handleRoleChange(nextRole: Role) {
    setRole(nextRole);
    setPrivileges([...DEFAULT_ROLE_PRIVILEGES[nextRole]]);
    if (nextRole === "admin" || nextRole === "head_teacher") {
      setAllClassesAccess(true);
    } else if (nextRole === "teacher") {
      setAllClassesAccess(false);
      if (selectedClasses.length === 0) setSelectedClasses([1]);
    }
  }

  function togglePrivilege(key: AccessPrivilege) {
    setPrivileges((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key],
    );
  }

  function toggleClass(cid: number) {
    setSelectedClasses((prev) =>
      prev.includes(cid)
        ? prev.filter((id) => id !== cid)
        : [...prev, cid].sort((a, b) => a - b),
    );
  }

  function handleGeneratePassword() {
    const generated = generateStrongPassword();
    setPassword(generated);
    setShowPassword(true);
    setCopiedPwd(false);
  }

  async function handleCopyPassword() {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopiedPwd(true);
      setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const trimmedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();
    if (!trimmedName) {
      setLocalError("ব্যবহারকারীর পূর্ণ নাম লিখুন।");
      return;
    }
    if (
      !normalizedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      setLocalError("সঠিক ইমেইল ঠিকানা লিখুন।");
      return;
    }
    if (mode === "create" && password.length < 8) {
      setLocalError("নতুন ব্যবহারকারীর জন্য কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।");
      return;
    }
    if (mode === "edit" && password.length > 0 && password.length < 8) {
      setLocalError("নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।");
      return;
    }
    if (!allClassesAccess && selectedClasses.length === 0) {
      setLocalError("অন্তত একটি শ্রেণি নির্বাচন করুন অথবা 'সব শ্রেণি' চালু করুন।");
      return;
    }

    if (schoolOptions && schoolOptions.length > 0 && !selectedSchoolId) {
      setLocalError("একটি বিদ্যালয় নির্বাচন করুন।");
      return;
    }

    void onSubmit({
      email: normalizedEmail,
      fullName: trimmedName,
      password,
      role,
      assignedClassIds: allClassesAccess ? "all" : selectedClasses,
      customPrivileges: privileges,
      approved,
      ...(schoolOptions && schoolOptions.length > 0
        ? { schoolId: selectedSchoolId }
        : {}),
    });
  }

  const displayError = localError || error;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        mode === "create"
          ? "নতুন ব্যবহারকারী বা অ্যাডমিন যোগ করুন"
          : "ব্যবহারকারীর তথ্য ও অনুমতি সম্পাদনা"
      }
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-emerald-900/20 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto max-h-[92dvh] flex flex-col">
        {/* Sovereign Accent Header */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 shrink-0"
        />
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 leading-snug">
              {mode === "create"
                ? "নতুন ব্যবহারকারী / অ্যাডমিন তৈরি করুন"
                : "ব্যবহারকারী ও অনুমতি সম্পাদনা"}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              ইমেইল, নাম, পাসওয়ার্ড এবং নির্বাচিত অ্যাক্সেস অনুমতি নির্ধারণ করুন
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form
          onSubmit={handleFormSubmit}
          className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1"
        >
          {schoolOptions && schoolOptions.length > 0 && (
            <div>
              <label
                htmlFor="admin-user-school"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                বিদ্যালয় নির্বাচন *
              </label>
              <select
                id="admin-user-school"
                value={selectedSchoolId}
                onChange={(e) => setSelectedSchoolId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              >
                {schoolOptions.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name} ({sc.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-800 dark:text-rose-200"
            >
              {displayError}
            </div>
          )}

          {/* Account Identity: Name + Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="admin-user-fullname"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                পূর্ণ নাম / ইউজারনেম *
              </label>
              <input
                id="admin-user-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="যেমন: মোঃ রফিকুল ইসলাম"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              />
            </div>

            <div>
              <label
                htmlFor="admin-user-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                ইমেইল ঠিকানা *
              </label>
              <input
                id="admin-user-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@school.edu.bd"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              />
            </div>
          </div>

          {/* Password Setup + Generator */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="admin-user-password"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {mode === "create"
                  ? "পাসওয়ার্ড নির্ধারণ করুন (কমপক্ষে ৮ অক্ষর) *"
                  : "নতুন পাসওয়ার্ড (ঐচ্ছিক — খালি রাখলে আগেরটি থাকবে)"}
              </label>
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 text-amber-950 dark:text-amber-200 text-xs font-heading font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
              >
                শক্তিশালী পাসওয়ার্ড তৈরি
              </button>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                id="admin-user-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "create"
                    ? "কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড"
                    : "পরিবর্তন করতে চাইলে নতুন পাসওয়ার্ড লিখুন"
                }
                autoComplete="new-password"
                className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                {showPassword ? "লুকান" : "দেখুন"}
              </button>
              {password && (
                <button
                  type="button"
                  onClick={() => void handleCopyPassword()}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-xs font-semibold text-bd-green-900 dark:text-emerald-200 hover:bg-emerald-100 whitespace-nowrap"
                >
                  <CopyIcon size={13} />
                  <span>{copiedPwd ? "কপি হয়েছে" : "কপি"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Role Selection + Approval Toggle */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ভূমিকা নির্বাচন করুন
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approved}
                  disabled={isLastApprovedAdmin}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="rounded border-slate-300 text-bd-green-700 focus:ring-bd-green-600"
                />
                <span>অ্যাকাউন্ট সক্রিয় ও অনুমোদিত</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ROLE_OPTIONS.map((opt) => {
                const selected = role === opt.value;
                const disabled = isLastApprovedAdmin && opt.value !== "admin";
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRoleChange(opt.value)}
                    className={`text-left p-3 rounded-xl border transition-all disabled:opacity-50 ${
                      selected
                        ? "border-bd-green-700 bg-emerald-50/80 dark:bg-emerald-950/50 ring-1 ring-bd-green-700/40"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-heading font-bold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </span>
                      {selected && (
                        <CheckCircleIcon
                          size={14}
                          className="text-bd-green-700 dark:text-emerald-400 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                      {opt.hint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Class Scope Selection */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                শ্রেণি অ্যাক্সেস পরিসর
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-bd-green-800 dark:text-emerald-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allClassesAccess}
                  onChange={(e) => setAllClassesAccess(e.target.checked)}
                  className="rounded border-slate-300 text-bd-green-700 focus:ring-bd-green-600"
                />
                <span>সব শ্রেণিতে অ্যাক্সেস (১ম–৫ম)</span>
              </label>
            </div>
            {!allClassesAccess && (
              <div className="flex flex-wrap gap-2 pt-1">
                {CLASS_LIST.map((cid) => {
                  const checked = selectedClasses.includes(cid);
                  return (
                    <button
                      key={cid}
                      type="button"
                      onClick={() => toggleClass(cid)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold border transition-colors ${
                        checked
                          ? "bg-bd-green-800 text-white border-bd-green-800"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {CLASS_NAMES[cid]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selective Access Privileges Matrix */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-heading font-bold text-slate-900 dark:text-slate-100">
                  নির্বাচিত অ্যাক্সেস অনুমতি ({toBn(privileges.length)}/
                  {toBn(ALL_ACCESS_PRIVILEGES.length)})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  এই ব্যবহারকারী ঠিক কোন কোন মডিউল ব্যবহার করতে পারবেন তা বেছে দিন
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPrivileges(ALL_ACCESS_PRIVILEGES.map((p) => p.key))
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-bd-green-900 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100"
                >
                  সব নির্বাচন
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPrivileges([...DEFAULT_ROLE_PRIVILEGES[role]])
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200/70"
                >
                  রোল ডিফল্ট
                </button>
                <button
                  type="button"
                  onClick={() => setPrivileges([])}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200/70"
                >
                  শুধু দেখা
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_ACCESS_PRIVILEGES.map((priv) => {
                const checked = privileges.includes(priv.key);
                const locked =
                  isLastApprovedAdmin && priv.key === "users_manage";
                return (
                  <label
                    key={priv.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? "border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/50 dark:bg-emerald-950/30"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    } ${locked ? "opacity-75 cursor-not-allowed" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => togglePrivilege(priv.key)}
                      className="mt-0.5 rounded border-slate-300 text-bd-green-700 focus:ring-bd-green-600 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-heading font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {priv.labelBn}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
                        {priv.descBn}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-bold shadow-xs transition-colors disabled:opacity-50"
            >
              {isSaving
                ? "সংরক্ষণ হচ্ছে…"
                : mode === "create"
                  ? "ব্যবহারকারী তৈরি করুন"
                  : "পরিবর্তন সংরক্ষণ করুন"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
