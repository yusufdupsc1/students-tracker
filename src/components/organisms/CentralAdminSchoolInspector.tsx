import { useEffect, useState } from "react";
import { toBn } from "../../lib/numerals";

export interface SchoolInspectorSchool {
  readonly id: string;
  readonly name: string;
  readonly emis: string;
  readonly contact_email?: string;
  readonly village: string;
  readonly upazila: string;
  readonly district: string;
  readonly academic_year: number | null;
  readonly is_suspended: boolean;
  readonly student_count: number;
  readonly photo_count?: number;
  readonly media_kb?: number;
  readonly user_count: number;
  readonly attendance_count: number;
  readonly fln_count: number;
  readonly mtr_count: number;
}

export interface SchoolInspectorUser {
  readonly id: string;
  readonly school_id: string;
  readonly email: string;
  readonly full_name: string;
  readonly role: string;
  readonly approved: boolean;
}

export interface CentralAdminSchoolInspectorProps {
  readonly school: SchoolInspectorSchool | null;
  readonly users: readonly SchoolInspectorUser[];
  readonly onClose: () => void;
  readonly onCopyInviteLink: (schoolId: string) => void;
  readonly onEditSchool: (school: SchoolInspectorSchool) => void;
  readonly onManageSchoolUsers: (schoolId: string) => void;
  readonly onAddUser?: ((schoolId: string) => void) | undefined;
  readonly onEditUser?: ((userId: string) => void) | undefined;
  readonly onDeleteUser?: ((userId: string) => void) | undefined;
}

const ROLE_LABELS: Record<string, string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  headteacher: "প্রধান শিক্ষক",
  teacher: "সহকারী শিক্ষক",
  viewer: "পর্যবেক্ষক",
};

/**
 * Slide-over / modal inspector displaying full school profile, telemetry,
 * media storage footprint, associated users, and 1-click teacher invite
 * (Copy URL, QR Code, and WhatsApp share) for Central Admin.
 */
export function CentralAdminSchoolInspector({
  school,
  users,
  onClose,
  onCopyInviteLink,
  onEditSchool,
  onManageSchoolUsers,
  onAddUser,
  onEditUser,
  onDeleteUser,
}: CentralAdminSchoolInspectorProps) {
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const inviteUrl = school
    ? typeof window !== "undefined"
      ? `${window.location.origin}/signup?school=${encodeURIComponent(school.id)}`
      : `https://bdgps.vercel.app/signup?school=${encodeURIComponent(school.id)}`
    : "";

  useEffect(() => {
    setShowQr(false);
    setQrDataUrl("");
  }, [school?.id]);

  useEffect(() => {
    if (!showQr || !inviteUrl) return;
    let active = true;
    void (async () => {
      try {
        const QRCode = await import("qrcode");
        const dataUrl = await QRCode.toDataURL(inviteUrl, {
          width: 184,
          margin: 1,
          color: { dark: "#064e3b", light: "#ffffff" },
        });
        if (active) setQrDataUrl(dataUrl);
      } catch {
        if (active) setQrDataUrl("");
      }
    })();
    return () => {
      active = false;
    };
  }, [showQr, inviteUrl]);

  useEffect(() => {
    if (!school) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [school, onClose]);

  if (!school) return null;

  const schoolUsers = users.filter((u) => u.school_id === school.id);
  const whatsappText = encodeURIComponent(
    `${school.name}-এর ডিজিটাল পোর্টালে শিক্ষক হিসেবে যোগ দিতে নিচের লিংকে ক্লিক করে অ্যাকাউন্ট তৈরি করুন:\n${inviteUrl}\nস্কুল কোড: ${school.id}`,
  );
  const whatsappUrl = `https://wa.me/?text=${whatsappText}`;

  const activityScore = Math.min(
    100,
    (school.student_count > 0 ? 40 : 0) +
      (school.user_count > 0 ? 20 : 0) +
      (school.attendance_count > 0 ? 20 : 0) +
      (school.fln_count + school.mtr_count > 0 ? 20 : 0),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-inspector-title"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full max-h-dvh overflow-y-auto bg-surface-raised dark:bg-slate-900 border-l border-border-subtle dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-micro px-2 py-0.5 rounded-md bg-surface-muted dark:bg-slate-800 text-text-secondary">
                {school.id}
              </span>
              <span
                className={`text-micro px-2 py-0.5 rounded-md font-semibold ${
                  school.is_suspended
                    ? "bg-rose-100 dark:bg-rose-950 text-bd-red-700 dark:text-rose-300"
                    : "bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300"
                }`}
              >
                {school.is_suspended ? "স্থগিত" : "সচল"}
              </span>
            </div>
            <h2
              id="school-inspector-title"
              className="text-lg font-heading font-bold text-text-primary mt-1.5 break-words"
            >
              {school.name}
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              {[school.village, school.upazila, school.district]
                .filter(Boolean)
                .join(", ") || "ঠিকানা যুক্ত হয়নি"}{" "}
              • শিক্ষাবর্ষ {toBn(school.academic_year ?? 2027)}
            </p>
          </div>
          <button
            type="button"
            aria-label="বন্ধ করুন"
            onClick={onClose}
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-lg font-bold text-text-secondary hover:bg-surface-muted dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>

        {/* School Details & Onboarding Invite Link */}
        <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-950/60 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary">বিদ্যালয়ের ইমেইল</span>
            <span className="font-semibold text-text-primary break-all text-right">
              {school.contact_email || "যুক্ত হয়নি"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary">EMIS কোড</span>
            <span className="font-semibold text-text-primary tabular-nums">
              {school.emis ? toBn(school.emis) : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary">মিডিয়া স্টোরেজ</span>
            <span className="font-semibold text-text-primary tabular-nums">
              {toBn(school.photo_count ?? 0)}টি ছবি •{" "}
              {toBn(Number((school.media_kb ?? 0).toFixed(1)))} KB
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-text-secondary">সক্রিয়তা সূচক</span>
            <span className="font-bold text-bd-green-700 dark:text-emerald-400 tabular-nums">
              {toBn(activityScore)}%
            </span>
          </div>
          <div className="pt-2.5 border-t border-border-subtle dark:border-slate-800 space-y-2">
            <div className="text-micro font-semibold text-text-secondary">
              শিক্ষক নিবন্ধন ইনভাইট লিংক ও QR
            </div>
            <code className="block w-full truncate rounded-lg bg-surface-muted dark:bg-slate-800 px-2.5 py-1.5 text-micro text-text-primary">
              {inviteUrl}
            </code>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onCopyInviteLink(school.id)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-bd-green-700 hover:bg-bd-green-800 text-white text-micro font-bold cursor-pointer transition-colors"
              >
                লিংক কপি
              </button>
              <button
                type="button"
                onClick={() => setShowQr((prev) => !prev)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-800 hover:bg-surface-muted dark:hover:bg-slate-700 text-text-primary text-micro font-bold cursor-pointer transition-colors"
              >
                {showQr ? "QR লুকান" : "QR কোড"}
              </button>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-micro font-bold inline-flex items-center justify-center transition-colors"
              >
                WhatsApp
              </a>
            </div>
            {showQr && (
              <div className="pt-2 flex flex-col items-center gap-1.5 rounded-xl bg-white p-3 border border-border-subtle">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`${school.name} শিক্ষক ইনভাইট QR কোড`}
                    className="w-40 h-40 object-contain"
                  />
                ) : (
                  <span className="text-micro text-slate-600 py-8">
                    QR কোড তৈরি হচ্ছে...
                  </span>
                )}
                <span className="text-micro text-slate-700 font-semibold text-center">
                  স্ক্যান করে সরাসরি {school.name}-এ নিবন্ধন করুন
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live Record Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
          <div className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-800/50 p-3">
            <div className="text-base font-heading font-bold tabular-nums text-bd-green-700 dark:text-emerald-400">
              {toBn(school.student_count)}
            </div>
            <div className="text-micro text-text-secondary mt-0.5">
              শিক্ষার্থী
            </div>
          </div>
          <div className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-800/50 p-3">
            <div className="text-base font-heading font-bold tabular-nums text-text-primary">
              {toBn(school.user_count)}
            </div>
            <div className="text-micro text-text-secondary mt-0.5">
              ব্যবহারকারী
            </div>
          </div>
          <div className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-800/50 p-3">
            <div className="text-base font-heading font-bold tabular-nums text-text-primary">
              {toBn(school.attendance_count)}
            </div>
            <div className="text-micro text-text-secondary mt-0.5">হাজিরা</div>
          </div>
          <div className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-800/50 p-3">
            <div className="text-base font-heading font-bold tabular-nums text-text-primary">
              {toBn(school.fln_count + school.mtr_count)}
            </div>
            <div className="text-micro text-text-secondary mt-0.5">FLN/MTR</div>
          </div>
        </div>

        {/* School Users List */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-heading font-bold text-text-primary">
              নিবন্ধিত ব্যবহারকারী ({toBn(schoolUsers.length)})
            </h3>
            <div className="flex items-center gap-2">
              {onAddUser && (
                <button
                  type="button"
                  onClick={() => onAddUser(school.id)}
                  className="px-2.5 py-1 rounded-lg bg-bd-green-700 hover:bg-bd-green-800 text-white text-micro font-bold cursor-pointer transition-colors"
                >
                  + নতুন শিক্ষক
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onManageSchoolUsers(school.id);
                  onClose();
                }}
                className="text-xs font-semibold text-bd-green-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                অ্যাক্সেস ম্যানেজ করুন →
              </button>
            </div>
          </div>
          {schoolUsers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border-subtle dark:border-slate-800 p-3 text-xs text-text-secondary text-center">
              এই বিদ্যালয়ে এখনো কোনো ব্যবহারকারী যুক্ত হয়নি।
            </p>
          ) : (
            <ul className="space-y-2">
              {schoolUsers.map((u) => (
                <li
                  key={u.id}
                  className="rounded-xl border border-border-subtle dark:border-slate-800 bg-surface dark:bg-slate-800/40 px-3 py-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-text-primary truncate">
                        {u.full_name}
                      </div>
                      <div className="text-micro text-text-secondary truncate">
                        {u.email}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-micro px-2 py-0.5 rounded-md bg-surface-muted dark:bg-slate-800 text-text-secondary font-semibold">
                        {ROLE_LABELS[u.role] ?? u.role}
                      </span>
                      <span
                        className={`text-micro px-2 py-0.5 rounded-md font-semibold ${
                          u.approved
                            ? "bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300"
                            : "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {u.approved ? "সক্রিয়" : "অপেক্ষমাণ"}
                      </span>
                    </div>
                  </div>
                  {(onEditUser || onDeleteUser) && (
                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border-subtle/60 dark:border-slate-800/80">
                      {onEditUser && (
                        <button
                          type="button"
                          onClick={() => onEditUser(u.id)}
                          className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-bd-green-800 dark:text-emerald-300 text-micro font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                        >
                          সম্পাদনা ও অনুমতি
                        </button>
                      )}
                      {onDeleteUser && (
                        <button
                          type="button"
                          onClick={() => onDeleteUser(u.id)}
                          className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-bd-red-700 dark:text-rose-300 text-micro font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          মুছুন
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-border-subtle dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold text-text-primary hover:bg-surface-muted dark:hover:bg-slate-800 cursor-pointer"
          >
            বন্ধ করুন
          </button>
          <button
            type="button"
            onClick={() => {
              onEditSchool(school);
              onClose();
            }}
            className="min-h-[38px] px-4 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold cursor-pointer"
          >
            তথ্য এডিট করুন
          </button>
        </div>
      </div>
    </div>
  );
}
