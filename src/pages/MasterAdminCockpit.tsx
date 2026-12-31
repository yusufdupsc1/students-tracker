import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { isPrimaryAdminEmail } from "../lib/localAuth";
import { toBn } from "../lib/calculations";
import {
  clearLocalDeadLetters,
  fetchMasterCockpitOverview,
  listLocalDeadLetters,
  masterCreateSchool,
  masterDeleteSchool,
  masterDeleteUser,
  masterManageUser,
  masterRepairCloudDatabase,
  masterUpdateSchool,
  requeueLocalDeadLetters,
  type MasterCockpitOverview,
  type MasterSchoolRow,
  type MasterUserRow,
} from "../services/masterAdminService";
import type { SyncOutboxRecord } from "../types";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { CentralAdminWidgets } from "../components/organisms/CentralAdminWidgets";

type CockpitTab = "schools" | "users" | "diagnostics" | "audits";

interface SchoolFormState {
  mode: "create" | "edit";
  schoolId: string;
  name: string;
  emis: string;
  contactEmail: string;
  village: string;
  upazila: string;
  district: string;
  academicYear: string;
}

const ROLE_LABELS: Record<MasterUserRow["role"], string> = {
  admin: "অ্যাডমিন",
  headteacher: "প্রধান শিক্ষক",
  teacher: "সহকারী শিক্ষক",
  viewer: "পর্যবেক্ষক",
};

function generateSchoolSlug(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)] ?? "x";
  }
  return `sch-${suffix}`;
}

export default function MasterAdminCockpit() {
  const { user, profile, signOut } = useAuth();
  const isMaster = isPrimaryAdminEmail(user?.email ?? "");

  const [tab, setTab] = useState<CockpitTab>("schools");
  const [overview, setOverview] = useState<MasterCockpitOverview | null>(null);
  const [deadLetters, setDeadLetters] = useState<SyncOutboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<
    "all" | "active" | "suspended"
  >("all");
  const [userStatusFilter, setUserStatusFilter] = useState<
    "all" | "approved" | "pending"
  >("all");
  const [userSchoolFilter, setUserSchoolFilter] = useState<string>("all");
  const [toast, setToast] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);

  const [schoolModal, setSchoolModal] = useState<SchoolFormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MasterSchoolRow | null>(
    null,
  );
  const [deleteUserTarget, setDeleteUserTarget] =
    useState<MasterUserRow | null>(null);

  const notify = (text: string, tone: "success" | "error") => {
    setToast({ text, tone });
  };

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, dl] = await Promise.all([
        fetchMasterCockpitOverview(),
        listLocalDeadLetters(),
      ]);
      setOverview(ov);
      setDeadLetters(dl);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "সিস্টেম ডেটা লোড করা যায়নি",
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isMaster) {
      void refresh();
    } else {
      setLoading(false);
    }
  }, [isMaster, refresh]);

  const filteredSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = overview?.schools ?? [];
    return list.filter((s) => {
      if (schoolStatusFilter === "active" && s.is_suspended) return false;
      if (schoolStatusFilter === "suspended" && !s.is_suspended) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.upazila.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.emis.toLowerCase().includes(q)
      );
    });
  }, [overview?.schools, search, schoolStatusFilter]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = overview?.users ?? [];
    return list.filter((u) => {
      if (userStatusFilter === "approved" && !u.approved) return false;
      if (userStatusFilter === "pending" && u.approved) return false;
      if (userSchoolFilter !== "all" && u.school_id !== userSchoolFilter)
        return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.school_name.toLowerCase().includes(q) ||
        u.school_id.toLowerCase().includes(q)
      );
    });
  }, [overview?.users, search, userStatusFilter, userSchoolFilter]);

  const handleCopySchoolId = async (schoolId: string) => {
    try {
      await navigator.clipboard.writeText(schoolId);
      notify(`স্কুল আইডি "${schoolId}" কপি করা হয়েছে`, "success");
    } catch {
      notify(`স্কুল আইডি: ${schoolId}`, "success");
    }
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const schoolLines = [
      [
        "School ID",
        "School Name",
        "EMIS",
        "Upazila",
        "District",
        "Year",
        "Status",
        "Students",
        "Users",
        "Attendance",
        "FLN",
        "MTR",
      ]
        .map(esc)
        .join(","),
      ...overview.schools.map((s) =>
        [
          s.id,
          s.name,
          s.emis,
          s.upazila,
          s.district,
          s.academic_year ?? 2027,
          s.is_suspended ? "SUSPENDED" : "ACTIVE",
          s.student_count,
          s.user_count,
          s.attendance_count,
          s.fln_count,
          s.mtr_count,
        ]
          .map(esc)
          .join(","),
      ),
      "",
      [
        "User Email",
        "Full Name",
        "School ID",
        "School Name",
        "Role",
        "Approved",
      ]
        .map(esc)
        .join(","),
      ...overview.users.map((u) =>
        [
          u.email,
          u.full_name,
          u.school_id,
          u.school_name,
          u.role,
          u.approved ? "YES" : "PENDING",
        ]
          .map(esc)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + schoolLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `central-admin-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("CSV সিস্টেম রিপোর্ট ডাউনলোড শুরু হয়েছে", "success");
  };

  const handleExportJson = () => {
    if (!overview) return;
    const blob = new Blob([JSON.stringify(overview, null, 2)], {
      type: "application/json;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `central-admin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("JSON সিস্টেম ব্যাকআপ ডাউনলোড শুরু হয়েছে", "success");
  };

  const handleSaveSchool = async () => {
    if (!schoolModal) return;
    if (!schoolModal.name.trim()) {
      notify("বিদ্যালয়ের নাম আবশ্যক", "error");
      return;
    }
    setBusy(true);
    try {
      const yearNum = Number.parseInt(schoolModal.academicYear, 10) || 2027;
      if (schoolModal.mode === "create") {
        await masterCreateSchool({
          schoolId: schoolModal.schoolId.trim().toLowerCase(),
          name: schoolModal.name,
          emis: schoolModal.emis,
          contactEmail: schoolModal.contactEmail,
          village: schoolModal.village,
          upazila: schoolModal.upazila,
          district: schoolModal.district,
          academicYear: yearNum,
        });
        notify(`নতুন বিদ্যালয় "${schoolModal.name}" তৈরি হয়েছে`, "success");
      } else {
        await masterUpdateSchool({
          schoolId: schoolModal.schoolId,
          name: schoolModal.name,
          emis: schoolModal.emis,
          contactEmail: schoolModal.contactEmail,
          village: schoolModal.village,
          upazila: schoolModal.upazila,
          district: schoolModal.district,
          academicYear: yearNum,
        });
        notify(`বিদ্যালয় "${schoolModal.name}" আপডেট হয়েছে`, "success");
      }
      setSchoolModal(null);
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "বিদ্যালয় সংরক্ষণ ব্যর্থ",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSuspend = async (school: MasterSchoolRow) => {
    setBusy(true);
    try {
      await masterUpdateSchool({
        schoolId: school.id,
        isSuspended: !school.is_suspended,
      });
      notify(
        school.is_suspended
          ? `"${school.name}" পুনরায় সচল করা হয়েছে`
          : `"${school.name}"-এর অ্যাক্সেস স্থগিত করা হয়েছে`,
        "success",
      );
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "অ্যাক্সেস পরিবর্তন ব্যর্থ",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteSchool = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await masterDeleteSchool(deleteTarget.id);
      notify(
        `বিদ্যালয় "${deleteTarget.name}" স্থায়ীভাবে মুছে ফেলা হয়েছে`,
        "success",
      );
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "বিদ্যালয় মুছে ফেলা ব্যর্থ",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUser = async (
    u: MasterUserRow,
    patch: {
      role?: MasterUserRow["role"];
      approved?: boolean;
      schoolId?: string;
    },
  ) => {
    setBusy(true);
    try {
      await masterManageUser({
        userId: u.id,
        ...(patch.role ? { role: patch.role } : {}),
        ...(typeof patch.approved === "boolean"
          ? { approved: patch.approved }
          : {}),
        ...(patch.schoolId ? { schoolId: patch.schoolId } : {}),
        ...(patch.role === "admin" || patch.role === "headteacher"
          ? { assignedClassIds: [1, 2, 3, 4, 5] }
          : {}),
      });
      notify(`"${u.full_name}"-এর অ্যাক্সেস আপডেট হয়েছে`, "success");
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "ব্যবহারকারী আপডেট ব্যর্থ",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setBusy(true);
    try {
      await masterDeleteUser(deleteUserTarget.id);
      notify(
        `"${deleteUserTarget.email}" অ্যাকাউন্টটি স্থায়ীভাবে ডিলিট করা হয়েছে`,
        "success",
      );
      setDeleteUserTarget(null);
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "ব্যবহারকারী ডিলিট ব্যর্থ হয়েছে",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCloudRepair = async () => {
    setBusy(true);
    try {
      const rep = await masterRepairCloudDatabase();
      notify(
        `ক্লাউড রিপেয়ার সম্পন্ন: ${toBn(rep.attendance_reconciled)}টি উপস্থিতি ঠিক, ${toBn(rep.expired_ops_purged)}টি পুরোনো অপস ও ${toBn(rep.schools_repaired)}টি স্কুল সিড করা হয়েছে।`,
        "success",
      );
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "ক্লাউড রিপেয়ার ব্যর্থ",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClearDeadLetters = async () => {
    setBusy(true);
    try {
      const count = await clearLocalDeadLetters();
      notify(
        `${toBn(count)}টি ডেড-লেটার সিঙ্ক ত্রুটি পরিষ্কার করা হয়েছে`,
        "success",
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleReplayDeadLetters = async () => {
    setBusy(true);
    try {
      const count = await requeueLocalDeadLetters();
      notify(
        `${toBn(count)}টি ডেড-লেটার পুনরায় সিঙ্ক কিউতে পাঠানো হয়েছে`,
        "success",
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  if (!isMaster) {
    return (
      <div className="min-h-dvh w-full bg-surface dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-300 dark:border-rose-800 bg-surface-raised dark:bg-slate-900 p-6 text-center space-y-4">
          <div className="inline-flex px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-950 text-bd-red-700 dark:text-rose-300 text-xs font-bold">
            সেন্ট্রাল অ্যাডমিন অ্যাক্সেস সংরক্ষিত
          </div>
          <h1 className="text-xl font-heading font-bold text-text-primary">
            অনুমোদিত সিস্টেম অ্যাডমিন নন
          </h1>
          <p className="text-sm text-text-secondary">
            এই কেন্দ্রীয় বিদ্যালয় ব্যবস্থাপনা প্যানেলটি কেবল অনুমোদিত সিস্টেম অ্যাডমিন
            অ্যাকাউন্টের জন্য সংরক্ষিত।
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              to="/login?returnTo=/app/master-admin"
              className="px-4 py-2 rounded-xl bg-bd-green-700 text-white text-sm font-semibold hover:bg-bd-green-800 transition-colors"
            >
              সেন্ট্রাল অ্যাডমিন লগইন
            </Link>
            <Link
              to="/app/dashboard"
              className="px-4 py-2 rounded-xl border border-border-subtle text-text-primary text-sm font-semibold hover:bg-surface-muted transition-colors"
            >
              ড্যাশবোর্ডে ফিরুন
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const t = overview?.telemetry;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden bg-surface dark:bg-slate-950 text-text-primary">
      {/* Central Administration Header */}
      <header className="sticky top-0 z-30 border-b border-bd-green-800/30 dark:border-emerald-900/60 bg-bd-green-950 text-white backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="text-micro font-semibold uppercase tracking-wider text-emerald-200">
                CENTRAL SCHOOL ADMINISTRATION
              </span>
              {overview && (
                <span
                  className={`px-2 py-0.5 rounded-full text-micro font-bold ${
                    overview.source === "cloud"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                      : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                  }`}
                >
                  {overview.source === "cloud" ? "ক্লাউড লাইভ" : "লোকাল ফলব্যাক"}
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-heading font-bold truncate mt-0.5">
              সেন্ট্রাল অ্যাডমিন প্যানেল • সকল বিদ্যালয় ব্যবস্থাপনা
            </h1>
            <p className="text-micro text-emerald-100/80 mt-0.5 truncate">
              অ্যাডমিন: {profile?.full_name || "ইউসুফ আলী"} ({user?.email})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DarkModeToggle variant="hero" />
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading || busy}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold border border-white/15 transition-colors disabled:opacity-50"
            >
              রিফ্রেশ
            </button>
            <Link
              to="/"
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold border border-white/15 transition-colors"
            >
              হোম পেজ
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-3 py-1.5 rounded-xl bg-bd-red-600/80 hover:bg-bd-red-600 text-xs font-semibold transition-colors"
            >
              লগআউট
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-5 space-y-5">
        {toast && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
              toast.tone === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-bd-green-800 dark:text-emerald-200"
                : "bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-200"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs font-bold opacity-80 hover:opacity-100 shrink-0"
            >
              বন্ধ করুন
            </button>
          </div>
        )}

        {/* Global Telemetry KPI Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-text-secondary">
              মোট বিদ্যালয়
            </div>
            <div className="text-2xl font-heading font-bold text-bd-green-700 dark:text-emerald-400 tabular-nums mt-1">
              {toBn(t?.total_schools ?? 0)}
            </div>
            <div className="text-xs text-text-tertiary mt-1">
              সচল: {toBn(t?.active_schools ?? 0)} • স্থগিত:{" "}
              {toBn(t?.suspended_schools ?? 0)}
            </div>
          </div>

          <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-text-secondary">
              মোট শিক্ষার্থী (সব স্কুল)
            </div>
            <div className="text-2xl font-heading font-bold text-text-primary tabular-nums mt-1">
              {toBn(t?.total_students ?? 0)}
            </div>
            <div className="text-xs text-text-tertiary mt-1">
              হাজিরা: {toBn(t?.total_attendance ?? 0)} • FLN:{" "}
              {toBn(t?.total_fln ?? 0)}
            </div>
          </div>

          <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-text-secondary">
              ব্যবহারকারী ও অ্যাক্সেস
            </div>
            <div className="text-2xl font-heading font-bold text-text-primary tabular-nums mt-1">
              {toBn(t?.total_users ?? 0)}
            </div>
            <div className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              অনুমোদনের অপেক্ষায়: {toBn(t?.pending_users ?? 0)} জন
            </div>
          </div>

          <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4">
            <div className="text-xs font-semibold text-text-secondary">
              সিঙ্ক ও রিয়েল-টাইম হেলথ
            </div>
            <div
              className={`text-2xl font-heading font-bold tabular-nums mt-1 ${
                deadLetters.length > 0
                  ? "text-bd-red-600 dark:text-rose-400"
                  : "text-bd-green-700 dark:text-emerald-400"
              }`}
            >
              {deadLetters.length > 0
                ? `${toBn(deadLetters.length)} ডেড-লেটার`
                : "১০০% সুস্থ"}
            </div>
            <div className="text-xs text-text-tertiary mt-1">
              রিয়েল-টাইম টেবিল: {toBn(t?.realtime_tables ?? 0)}টি
            </div>
          </div>
        </section>

        {/* Enterprise Analytics, Capacity Gauge & Quick Ops Widgets */}
        <CentralAdminWidgets
          overview={overview}
          deadLetterCount={deadLetters.length}
          busy={busy}
          onJumpPendingUsers={() => {
            setTab("users");
            setUserStatusFilter("pending");
            setUserSchoolFilter("all");
          }}
          onOpenCreateSchool={() =>
            setSchoolModal({
              mode: "create",
              schoolId: generateSchoolSlug(),
              name: "",
              emis: "",
              contactEmail: "",
              village: "",
              upazila: "",
              district: "",
              academicYear: "2027",
            })
          }
          onRunCloudRepair={() => void handleCloudRepair()}
          onExportCsv={handleExportCsv}
          onExportJson={handleExportJson}
        />

        {/* Navigation Tabs + Search + Filters */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                [
                  "schools",
                  `সকল বিদ্যালয় (${toBn(overview?.schools.length ?? 0)})`,
                ],
                [
                  "users",
                  `অ্যাক্সেস নিয়ন্ত্রণ (${toBn(overview?.users.length ?? 0)})`,
                ],
                ["diagnostics", `বাগ ও রিপেয়ার (${toBn(deadLetters.length)})`],
                ["audits", `অডিট লগ (${toBn(overview?.audits.length ?? 0)})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                  tab === id
                    ? "bg-bd-green-700 text-white shadow-sm"
                    : "bg-surface-raised dark:bg-slate-900 border border-border-subtle dark:border-slate-800 text-text-secondary hover:text-text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(tab === "schools" || tab === "users") && (
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম, আইডি, ইমেইল বা উপজেলা খুঁজুন..."
                className="w-full sm:w-64 px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-sm text-text-primary"
              />
            )}
            {tab === "schools" && (
              <button
                type="button"
                onClick={() =>
                  setSchoolModal({
                    mode: "create",
                    schoolId: generateSchoolSlug(),
                    name: "",
                    emis: "",
                    contactEmail: "",
                    village: "",
                    upazila: "",
                    district: "",
                    academicYear: "2027",
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
              >
                + নতুন বিদ্যালয়
              </button>
            )}
          </div>
        </section>

        {/* Tab 1: Schools Management */}
        {tab === "schools" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "সকল বিদ্যালয়"],
                  ["active", "সক্রিয়"],
                  ["suspended", "স্থগিত"],
                ] as const
              ).map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSchoolStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    schoolStatusFilter === st
                      ? "bg-bd-green-700 text-white"
                      : "bg-surface-raised dark:bg-slate-900 border border-border-subtle dark:border-slate-800 text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {loading && !overview ? (
                <div className="col-span-full rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-8 text-center text-sm text-text-secondary">
                  সকল বিদ্যালয়ের তথ্য লোড হচ্ছে...
                </div>
              ) : filteredSchools.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-8 text-center text-sm text-text-secondary">
                  কোনো বিদ্যালয় পাওয়া যায়নি।
                </div>
              ) : (
                filteredSchools.map((s) => (
                  <article
                    key={s.id}
                    className={`rounded-2xl border p-4 bg-surface-raised dark:bg-slate-900 space-y-3 ${
                      s.is_suspended
                        ? "border-rose-400 dark:border-rose-800"
                        : "border-border-subtle dark:border-slate-800"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-micro px-2 py-0.5 rounded-md bg-surface-muted dark:bg-slate-800 text-text-secondary">
                            {s.id}
                          </span>
                          {s.id === "school" && (
                            <span className="text-micro px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300 font-semibold">
                              মূল বিদ্যালয়
                            </span>
                          )}
                          <span
                            className={`text-micro px-2 py-0.5 rounded-md font-semibold ${
                              s.is_suspended
                                ? "bg-rose-100 dark:bg-rose-950 text-bd-red-700 dark:text-rose-300"
                                : "bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300"
                            }`}
                          >
                            {s.is_suspended ? "স্থগিত" : "সচল"}
                          </span>
                        </div>
                        <h2 className="text-base font-heading font-bold text-text-primary mt-1.5 break-words">
                          {s.name}
                        </h2>
                        <p className="text-xs text-text-secondary mt-0.5">
                          {[s.village, s.upazila, s.district]
                            .filter(Boolean)
                            .join(", ") || "ঠিকানা যুক্ত হয়নি"}{" "}
                          • শিক্ষাবর্ষ {toBn(s.academic_year ?? 2027)}
                          {s.emis ? ` • EMIS: ${toBn(s.emis)}` : ""}
                        </p>
                        {s.contact_email && (
                          <p className="text-micro text-bd-green-700 dark:text-emerald-300 font-medium mt-0.5 break-all">
                            বিদ্যালয়ের ইমেইল: {s.contact_email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className="rounded-xl bg-surface-muted dark:bg-slate-800/70 py-2 px-1">
                        <div className="text-sm font-bold tabular-nums">
                          {toBn(s.student_count)}
                        </div>
                        <div className="text-micro text-text-secondary">
                          শিক্ষার্থী
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface-muted dark:bg-slate-800/70 py-2 px-1">
                        <div className="text-sm font-bold tabular-nums">
                          {toBn(s.user_count)}
                        </div>
                        <div className="text-micro text-text-secondary">
                          শিক্ষক
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface-muted dark:bg-slate-800/70 py-2 px-1">
                        <div className="text-sm font-bold tabular-nums">
                          {toBn(s.attendance_count)}
                        </div>
                        <div className="text-micro text-text-secondary">
                          হাজিরা
                        </div>
                      </div>
                      <div className="rounded-xl bg-surface-muted dark:bg-slate-800/70 py-2 px-1">
                        <div className="text-sm font-bold tabular-nums">
                          {toBn(s.fln_count + s.mtr_count)}
                        </div>
                        <div className="text-micro text-text-secondary">
                          FLN/MTR
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy || overview?.source !== "cloud"}
                        onClick={() =>
                          setSchoolModal({
                            mode: "edit",
                            schoolId: s.id,
                            name: s.name,
                            emis: s.emis,
                            contactEmail: s.contact_email ?? "",
                            village: s.village,
                            upazila: s.upazila,
                            district: s.district,
                            academicYear: String(s.academic_year ?? 2027),
                          })
                        }
                        className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold hover:bg-surface-muted dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        সম্পাদনা
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySchoolId(s.id)}
                        className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-muted dark:hover:bg-slate-800"
                      >
                        আইডি কপি
                      </button>
                      {s.id !== "school" && (
                        <>
                          <button
                            type="button"
                            disabled={busy || overview?.source !== "cloud"}
                            onClick={() => void handleToggleSuspend(s)}
                            className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-50"
                          >
                            {s.is_suspended ? "সচল করুন" : "অ্যাক্সেস স্থগিত"}
                          </button>
                          <button
                            type="button"
                            disabled={busy || overview?.source !== "cloud"}
                            onClick={() => setDeleteTarget(s)}
                            className="px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                          >
                            ডিলিট
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))
              )}
            </section>
          </div>
        )}

        {/* Tab 2: Global Access Control */}
        {tab === "users" && (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "সকল ব্যবহারকারী"],
                    ["approved", "অনুমোদিত"],
                    ["pending", "অপেক্ষমাণ"],
                  ] as const
                ).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setUserStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      userStatusFilter === st
                        ? "bg-bd-green-700 text-white"
                        : "bg-surface-raised dark:bg-slate-900 border border-border-subtle dark:border-slate-800 text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <select
                aria-label="বিদ্যালয় অনুযায়ী ফিল্টার"
                value={userSchoolFilter}
                onChange={(e) => setUserSchoolFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-xs font-semibold text-text-primary max-w-full"
              >
                <option value="all">সকল বিদ্যালয়</option>
                {(overview?.schools ?? []).map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name} ({sc.id})
                  </option>
                ))}
              </select>
            </div>
            {filteredUsers.map((u) => {
              const isMasterRow = isPrimaryAdminEmail(u.email);
              return (
                <div
                  key={u.id}
                  className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading font-bold text-sm text-text-primary">
                        {u.full_name}
                      </span>
                      <span
                        className={`text-micro px-2 py-0.5 rounded-full font-semibold ${
                          u.approved
                            ? "bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300"
                            : "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {u.approved ? "অনুমোদিত" : "স্থগিত / অপেক্ষমাণ"}
                      </span>
                      {isMasterRow && (
                        <span className="text-micro px-2 py-0.5 rounded-full bg-bd-green-700 text-white font-bold">
                          সেন্ট্রাল অ্যাডমিন
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-text-secondary mt-1 break-all">
                      {u.email} • বিদ্যালয়: <strong>{u.school_name}</strong> (
                      <span className="font-mono">{u.school_id}</span>)
                    </div>
                  </div>

                  {!isMasterRow && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`${u.full_name} ভূমিকা`}
                        value={u.role}
                        disabled={busy || overview?.source !== "cloud"}
                        onChange={(e) =>
                          void handleUpdateUser(u, {
                            role: e.target.value as MasterUserRow["role"],
                          })
                        }
                        className="px-2.5 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800 text-xs font-semibold"
                      >
                        {(
                          Object.keys(ROLE_LABELS) as MasterUserRow["role"][]
                        ).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={`${u.full_name} বিদ্যালয়`}
                        value={u.school_id}
                        disabled={busy || overview?.source !== "cloud"}
                        onChange={(e) =>
                          void handleUpdateUser(u, { schoolId: e.target.value })
                        }
                        className="px-2.5 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800 text-xs font-semibold max-w-[180px]"
                      >
                        {(overview?.schools ?? []).map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.name} ({sc.id})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={busy || overview?.source !== "cloud"}
                        onClick={() =>
                          void handleUpdateUser(u, { approved: !u.approved })
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
                          u.approved
                            ? "border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            : "bg-bd-green-700 text-white hover:bg-bd-green-800"
                        }`}
                      >
                        {u.approved ? "অ্যাক্সেস স্থগিত" : "অনুমোদন দিন"}
                      </button>
                      <button
                        type="button"
                        disabled={busy || overview?.source !== "cloud"}
                        onClick={() => setDeleteUserTarget(u)}
                        className="px-3 py-1.5 rounded-xl border border-rose-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                      >
                        ডিলিট
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Tab 3: Bug & Sync Repair Bay */}
        {tab === "diagnostics" && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h2 className="text-base font-heading font-bold">
                  ক্লাউড ডেটাবেস রক্ষণাবেক্ষণ ও রিপেয়ার
                </h2>
                <p className="text-xs text-text-secondary mt-1">
                  সব স্কুলের পুরোনো ক্যাশড উপস্থিতি ঠিক করা, মিসিং স্কুল/ক্লাস সিড করা
                  এবং মেয়াদোত্তীর্ণ সিঙ্ক লগ পরিষ্কার করা — ১ ক্লিকেই।
                </p>
              </div>
              <button
                type="button"
                disabled={busy || overview?.source !== "cloud"}
                onClick={() => void handleCloudRepair()}
                className="w-full py-2.5 px-4 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                ১-ক্লিক Supabase ক্লাউড রিপেয়ার চালান
              </button>
            </div>

            <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-heading font-bold">
                    লোকাল ডেড-লেটার ও সিঙ্ক ত্রুটি ({toBn(deadLetters.length)})
                  </h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    ব্যর্থ সিঙ্ক আইটেম রিপ্লে বা পরিষ্কার করুন।
                  </p>
                </div>
                {deadLetters.length > 0 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReplayDeadLetters()}
                      className="px-3 py-1.5 rounded-xl bg-bd-green-700 text-white text-xs font-semibold"
                    >
                      সব রিপ্লে
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleClearDeadLetters()}
                      className="px-3 py-1.5 rounded-xl bg-bd-red-600 text-white text-xs font-semibold"
                    >
                      সব মুছুন
                    </button>
                  </div>
                )}
              </div>

              {deadLetters.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-3 text-xs text-bd-green-800 dark:text-emerald-300">
                  কোনো ডেড-লেটার বা সিঙ্ক ত্রুটি নেই — সবকিছু পরিষ্কার!
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {deadLetters.map((d) => (
                    <div
                      key={d.opId}
                      className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-3 text-xs space-y-1"
                    >
                      <div className="font-bold text-bd-red-700 dark:text-rose-300">
                        {d.entity} ({d.operation}) • স্কুল: {d.schoolId}
                      </div>
                      <div className="text-text-secondary break-all">
                        {d.lastError || d.lastErrorCode || "Unknown error"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Tab 4: Global Audit Logs */}
        {tab === "audits" && (
          <section className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted dark:bg-slate-800 text-text-secondary">
                  <tr>
                    <th className="px-3 py-2.5">স্কুল</th>
                    <th className="px-3 py-2.5">ব্যবহারকারী</th>
                    <th className="px-3 py-2.5">কার্যক্রম</th>
                    <th className="px-3 py-2.5">রিসোর্স</th>
                    <th className="px-3 py-2.5">সময়</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle dark:divide-slate-800">
                  {(overview?.audits ?? []).map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-mono">{a.school_id}</td>
                      <td className="px-3 py-2">{a.actor_email ?? "—"}</td>
                      <td className="px-3 py-2 font-semibold">{a.action}</td>
                      <td className="px-3 py-2">
                        {a.resource_type} ({a.resource_id.slice(0, 12)})
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {new Date(a.created_at).toLocaleString("bn-BD")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Create / Edit School Modal */}
      {schoolModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-heading font-bold">
              {schoolModal.mode === "create"
                ? "নতুন বিদ্যালয় তৈরি করুন"
                : "বিদ্যালয়ের তথ্য সম্পাদনা"}
            </h2>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  স্কুল আইডি (Slug)
                </label>
                <input
                  type="text"
                  disabled={schoolModal.mode === "edit"}
                  value={schoolModal.schoolId}
                  onChange={(e) =>
                    setSchoolModal({ ...schoolModal, schoolId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800 font-mono text-xs disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  বিদ্যালয়ের নাম *
                </label>
                <input
                  type="text"
                  value={schoolModal.name}
                  onChange={(e) =>
                    setSchoolModal({ ...schoolModal, name: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  বিদ্যালয়ের ইমেইল
                </label>
                <input
                  type="email"
                  placeholder="school@gmail.com"
                  value={schoolModal.contactEmail}
                  onChange={(e) =>
                    setSchoolModal({
                      ...schoolModal,
                      contactEmail: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    EMIS কোড
                  </label>
                  <input
                    type="text"
                    value={schoolModal.emis}
                    onChange={(e) =>
                      setSchoolModal({ ...schoolModal, emis: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    শিক্ষাবর্ষ
                  </label>
                  <input
                    type="number"
                    value={schoolModal.academicYear}
                    onChange={(e) =>
                      setSchoolModal({
                        ...schoolModal,
                        academicYear: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    উপজেলা
                  </label>
                  <input
                    type="text"
                    value={schoolModal.upazila}
                    onChange={(e) =>
                      setSchoolModal({
                        ...schoolModal,
                        upazila: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    জেলা
                  </label>
                  <input
                    type="text"
                    value={schoolModal.district}
                    onChange={(e) =>
                      setSchoolModal({
                        ...schoolModal,
                        district: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSchoolModal(null)}
                className="px-4 py-2 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveSchool()}
                className="px-4 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? "সংরক্ষণ হচ্ছে..." : "সংরক্ষণ করুন"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete School Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="বিদ্যালয় স্থায়ীভাবে মুছে ফেলবেন?"
        message={
          deleteTarget
            ? `"${deleteTarget.name}" (${deleteTarget.id}) এবং এর সকল শিক্ষার্থী, হাজিরা, FLN ও MTR রেকর্ড স্থায়ীভাবে মুছে যাবে।`
            : ""
        }
        confirmLabel="হ্যাঁ, মুছে ফেলুন"
        cancelLabel="বাতিল"
        tone="danger"
        isBusy={busy}
        onConfirm={() => void handleConfirmDeleteSchool()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Delete User Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteUserTarget)}
        title="ব্যবহারকারী স্থায়ীভাবে মুছে ফেলবেন?"
        message={
          deleteUserTarget
            ? `"${deleteUserTarget.full_name}" (${deleteUserTarget.email}) অ্যাকাউন্টটি প্রোফাইল ও অথেনটিকেশন থেকে স্থায়ীভাবে মুছে যাবে।`
            : ""
        }
        confirmLabel="হ্যাঁ, ডিলিট করুন"
        cancelLabel="বাতিল"
        tone="danger"
        isBusy={busy}
        onConfirm={() => void handleConfirmDeleteUser()}
        onCancel={() => setDeleteUserTarget(null)}
      />
    </div>
  );
}
