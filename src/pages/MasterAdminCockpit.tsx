import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { isPrimaryAdminEmail } from "../lib/localAuth";
import { signUpSupabase } from "../lib/supabaseAuth";
import { toBn } from "../lib/calculations";
import {
  clearLocalDeadLetters,
  fetchMasterCockpitOverview,
  listLocalDeadLetters,
  masterCreateCloudUser,
  masterCreateSchool,
  masterDeleteSchool,
  masterDeleteUser,
  masterManageUser,
  masterRepairCloudDatabase,
  masterUpdateCloudUser,
  masterUpdateSchool,
  masterSetSchoolSyncApproval,
  requeueLocalDeadLetters,
  type MasterCockpitOverview,
  type MasterSchoolRow,
  type MasterUserRow,
} from "../services/masterAdminService";
import type { SyncOutboxRecord } from "../types";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import { CentralAdminWidgets } from "../components/organisms/CentralAdminWidgets";
import { CentralAdminSchoolInspector } from "../components/organisms/CentralAdminSchoolInspector";
import { CloudPendingReviewPanel } from "../components/organisms/CloudPendingReviewPanel";
import { ALL_ACCESS_PRIVILEGES, getEffectivePrivileges } from "../auth/policy";
import type { AdminUserFormPayload } from "../components/organisms/AdminUserModal";

const AdminUserModal = lazy(() =>
  import("../components/organisms/AdminUserModal").then((m) => ({
    default: m.AdminUserModal,
  })),
);

type CockpitTab = "overview" | "schools" | "users" | "diagnostics" | "audits";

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
  createAdmin: boolean;
  adminFullName: string;
  adminEmail: string;
  adminPassword: string;
  sendVerificationEmail: boolean;
}

const ROLE_LABELS: Record<MasterUserRow["role"], string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  teacher: "সহকারী শিক্ষক",
  viewer: "পর্যবেক্ষক",
};

function formatBnDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("bn-BD", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

function generateSchoolSlug(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)] ?? "x";
  }
  return `sch-${suffix}`;
}

function generateAdminPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#";
  let out = "";
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)] ?? "A";
  }
  return out;
}

function createEmptySchoolForm(): SchoolFormState {
  return {
    mode: "create",
    schoolId: generateSchoolSlug(),
    name: "",
    emis: "",
    contactEmail: "",
    village: "",
    upazila: "",
    district: "",
    academicYear: String(new Date().getFullYear()),
    createAdmin: true,
    adminFullName: "",
    adminEmail: "",
    adminPassword: "",
    sendVerificationEmail: true,
  };
}

export default function MasterAdminCockpit() {
  const { user, profile, signOut } = useAuth();
  const isMaster = isPrimaryAdminEmail(user?.email ?? "");

  const [tab, setTab] = useState<CockpitTab>("overview");
  const [overview, setOverview] = useState<MasterCockpitOverview | null>(null);
  const [deadLetters, setDeadLetters] = useState<SyncOutboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [search, setSearch] = useState("");
  const [schoolStatusFilter, setSchoolStatusFilter] = useState<
    "all" | "active" | "suspended"
  >("all");
  const [schoolSort, setSchoolSort] = useState<"students" | "name" | "updated">(
    "students",
  );
  const [userStatusFilter, setUserStatusFilter] = useState<
    "all" | "approved" | "pending"
  >("all");
  const [userSchoolFilter, setUserSchoolFilter] = useState<string>("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditSchoolFilter, setAuditSchoolFilter] = useState<string>("all");
  const [auditActionFilter, setAuditActionFilter] = useState<string>("all");
  const [toast, setToast] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);

  const [schoolModal, setSchoolModal] = useState<SchoolFormState | null>(null);
  const [schoolModalError, setSchoolModalError] = useState<string | null>(null);
  const [inspectSchoolId, setInspectSchoolId] = useState<string | null>(null);
  const [bulkApproveOpen, setBulkApproveOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MasterSchoolRow | null>(
    null,
  );
  const [deleteUserTarget, setDeleteUserTarget] =
    useState<MasterUserRow | null>(null);
  const [userModalState, setUserModalState] = useState<
    | { mode: "create"; defaultSchoolId: string }
    | { mode: "edit"; user: MasterUserRow }
    | null
  >(null);
  const [userModalError, setUserModalError] = useState<string | null>(null);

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
      setLastRefreshedAt(new Date());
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

  useEffect(() => {
    if (!toast || toast.tone !== "success") return;
    const tId = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(tId);
  }, [toast]);

  useEffect(() => {
    if (!autoRefresh || !isMaster) return;
    const id = setInterval(() => {
      void refresh();
    }, 30_000);
    return () => clearInterval(id);
  }, [autoRefresh, isMaster, refresh]);

  useEffect(() => {
    if (!schoolModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSchoolModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [schoolModal]);

  const filteredSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = overview?.schools ?? [];
    const matched = list.filter((s) => {
      if (schoolStatusFilter === "active" && s.is_suspended) return false;
      if (schoolStatusFilter === "suspended" && !s.is_suspended) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.upazila.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.emis.toLowerCase().includes(q) ||
        (s.contact_email ?? "").toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => {
      if (schoolSort === "name") return a.name.localeCompare(b.name, "bn");
      if (schoolSort === "updated") {
        return (
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
      }
      return b.student_count - a.student_count;
    });
  }, [overview?.schools, search, schoolStatusFilter, schoolSort]);

  const pendingUsersList = useMemo(
    () =>
      (overview?.users ?? []).filter(
        (u) => !u.approved && !isPrimaryAdminEmail(u.email),
      ),
    [overview?.users],
  );

  const inspectedSchool = useMemo(
    () =>
      inspectSchoolId
        ? ((overview?.schools ?? []).find((s) => s.id === inspectSchoolId) ??
          null)
        : null,
    [inspectSchoolId, overview?.schools],
  );

  const auditActions = useMemo(() => {
    const set = new Set<string>();
    for (const a of overview?.audits ?? []) {
      if (a.action) set.add(a.action);
    }
    return Array.from(set).sort();
  }, [overview?.audits]);

  const filteredAudits = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return (overview?.audits ?? []).filter((a) => {
      if (auditSchoolFilter !== "all" && a.school_id !== auditSchoolFilter) {
        return false;
      }
      if (auditActionFilter !== "all" && a.action !== auditActionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        a.school_id.toLowerCase().includes(q) ||
        (a.actor_email ?? "").toLowerCase().includes(q) ||
        a.action.toLowerCase().includes(q) ||
        a.resource_type.toLowerCase().includes(q) ||
        a.resource_id.toLowerCase().includes(q)
      );
    });
  }, [overview?.audits, auditSearch, auditSchoolFilter, auditActionFilter]);

  const { centralAdminUsers, schoolUsersOnly } = useMemo(() => {
    const list = overview?.users ?? [];
    const central: MasterUserRow[] = [];
    const schoolOnly: MasterUserRow[] = [];
    for (const u of list) {
      if (u.school_id === "__central__" || isPrimaryAdminEmail(u.email)) {
        central.push(u);
      } else {
        schoolOnly.push(u);
      }
    }
    return { centralAdminUsers: central, schoolUsersOnly: schoolOnly };
  }, [overview?.users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schoolUsersOnly.filter((u) => {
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
  }, [schoolUsersOnly, search, userStatusFilter, userSchoolFilter]);

  const handleCopySchoolId = async (schoolId: string) => {
    try {
      await navigator.clipboard.writeText(schoolId);
      notify(`স্কুল আইডি "${schoolId}" কপি করা হয়েছে`, "success");
    } catch {
      notify(`স্কুল আইডি: ${schoolId}`, "success");
    }
  };

  const handleCopyInviteLink = async (schoolId: string) => {
    const url = `${window.location.origin}/signup?school=${encodeURIComponent(schoolId)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`শিক্ষক ইনভাইট লিংক কপি করা হয়েছে (${schoolId})`, "success");
    } catch {
      notify(`ইনভাইট লিংক: ${url}`, "success");
    }
  };

  const handleBulkApprovePending = async () => {
    if (pendingUsersList.length === 0) return;
    setBusy(true);
    try {
      let approvedCount = 0;
      for (const u of pendingUsersList) {
        await masterManageUser({ userId: u.id, approved: true });
        approvedCount += 1;
      }
      setBulkApproveOpen(false);
      notify(
        `${toBn(approvedCount)} জন অপেক্ষমাণ ব্যবহারকারীকে অনুমোদন দেওয়া হয়েছে`,
        "success",
      );
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "বাল্ক অনুমোদন ব্যর্থ হয়েছে",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportAuditCsv = () => {
    if (filteredAudits.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      [
        "School ID",
        "Actor Email",
        "Action",
        "Resource Type",
        "Resource ID",
        "Timestamp",
      ]
        .map(esc)
        .join(","),
      ...filteredAudits.map((a) =>
        [
          a.school_id,
          a.actor_email ?? "",
          a.action,
          a.resource_type,
          a.resource_id,
          a.created_at,
        ]
          .map(esc)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `central-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify("অডিট লগ CSV ডাউনলোড শুরু হয়েছে", "success");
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
    setSchoolModalError(null);
    if (!schoolModal.name.trim()) {
      const msg = "বিদ্যালয়ের নাম আবশ্যক";
      setSchoolModalError(msg);
      notify(msg, "error");
      return;
    }
    const trimmedEmail = schoolModal.contactEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = "সঠিক বিদ্যালয়ের ইমেইল ঠিকানা দিন";
      setSchoolModalError(msg);
      notify(msg, "error");
      return;
    }
    const shouldCreateAdmin =
      schoolModal.mode === "create" && schoolModal.createAdmin;
    const trimmedAdminEmail = schoolModal.adminEmail.trim().toLowerCase();
    const trimmedAdminName = schoolModal.adminFullName.trim();
    if (shouldCreateAdmin) {
      if (!trimmedAdminName) {
        const msg = "বিদ্যালয় অ্যাডমিনের পূর্ণ নাম দিন";
        setSchoolModalError(msg);
        notify(msg, "error");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedAdminEmail)) {
        const msg = "বিদ্যালয় অ্যাডমিনের সঠিক ইমেইল ঠিকানা দিন";
        setSchoolModalError(msg);
        notify(msg, "error");
        return;
      }
      if (schoolModal.adminPassword.length < 6) {
        const msg = "অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে";
        setSchoolModalError(msg);
        notify(msg, "error");
        return;
      }
    }
    setBusy(true);
    try {
      const yearNum =
        Number.parseInt(schoolModal.academicYear, 10) ||
        new Date().getFullYear();
      const normalizedSchoolId = schoolModal.schoolId.trim().toLowerCase();
      if (schoolModal.mode === "create") {
        await masterCreateSchool({
          schoolId: normalizedSchoolId,
          name: schoolModal.name,
          emis: schoolModal.emis,
          contactEmail: trimmedEmail || trimmedAdminEmail,
          village: schoolModal.village,
          upazila: schoolModal.upazila,
          district: schoolModal.district,
          academicYear: yearNum,
        });
        if (shouldCreateAdmin) {
          if (schoolModal.sendVerificationEmail) {
            const signUpRes = await signUpSupabase(
              trimmedAdminEmail,
              schoolModal.adminPassword,
              trimmedAdminName,
              schoolModal.name,
              {
                schoolId: normalizedSchoolId,
                schoolMode: "create",
                upazila: schoolModal.upazila.trim() || undefined,
                district: schoolModal.district.trim() || undefined,
                skipSaveSession: true,
              },
            );
            if (!signUpRes.ok && signUpRes.reason !== "confirmation_required") {
              const reasonMsg =
                signUpRes.reason === "user_already_exists"
                  ? `বিদ্যালয় তৈরি হয়েছে, তবে "${trimmedAdminEmail}" ইমেইলটি ইতিমধ্যে নিবন্ধিত।`
                  : signUpRes.reason === "over_email_send_rate_limit"
                    ? "বিদ্যালয় তৈরি হয়েছে, তবে ইমেইল পাঠানোর সীমা পূর্ণ হয়েছে — একটু পর আবার চেষ্টা করুন।"
                    : `বিদ্যালয় তৈরি হয়েছে, তবে অ্যাডমিন অ্যাকাউন্ট তৈরি ব্যর্থ (${signUpRes.reason ?? "ত্রুটি"})।`;
              setSchoolModalError(reasonMsg);
              notify(reasonMsg, "error");
              await refresh();
              return;
            }
            notify(
              `নতুন বিদ্যালয় "${schoolModal.name}" ও অ্যাডমিন অ্যাকাউন্ট তৈরি হয়েছে — ${trimmedAdminEmail} ঠিকানায় ভেরিফিকেশন লিংক পাঠানো হয়েছে (ভেরিফাই করলেই সরাসরি লগইন পেইজে নিয়ে যাবে)।`,
              "success",
            );
          } else {
            await masterCreateCloudUser({
              email: trimmedAdminEmail,
              password: schoolModal.adminPassword,
              fullName: trimmedAdminName,
              schoolId: normalizedSchoolId,
              role: "admin",
              approved: true,
              assignedClassIds: [],
              customPrivileges: null,
            });
            notify(
              `নতুন বিদ্যালয় "${schoolModal.name}" ও অ্যাডমিন অ্যাকাউন্ট তৈরি হয়েছে — এখনই লগইন করা যাবে।`,
              "success",
            );
          }
        } else {
          notify(`নতুন বিদ্যালয় "${schoolModal.name}" সংরক্ষণ হয়েছে`, "success");
        }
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
        notify(`বিদ্যালয় "${schoolModal.name}" হালনাগাদ হয়েছে`, "success");
      }
      setSchoolModalError(null);
      setSchoolModal(null);
      await refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "বিদ্যালয় সংরক্ষণ ব্যর্থ হয়েছে";
      setSchoolModalError(msg);
      notify(msg, "error");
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

  const handleToggleCloudSyncApproval = async (school: MasterSchoolRow) => {
    const nextApproved = school.cloud_sync_approved === false;
    setBusy(true);
    try {
      await masterSetSchoolSyncApproval(school.id, nextApproved);
      notify(
        nextApproved
          ? `"${school.name}"-এর ক্লাউড সিঙ্ক অনুমোদিত হয়েছে — স্কুল অ্যাডমিন এখন স্বাধীনভাবে সিঙ্ক করতে পারবেন।`
          : `"${school.name}"-এর ক্লাউড সিঙ্ক অনুমোদন স্থগিত করা হয়েছে।`,
        "success",
      );
      await refresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "সিঙ্ক অনুমোদন পরিবর্তন ব্যর্থ",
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
        ...(patch.role === "admin" || patch.role === "head_teacher"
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

  const handleSaveMasterUser = async (payload: AdminUserFormPayload) => {
    if (!userModalState) return;
    setBusy(true);
    setUserModalError(null);
    const assignedClassIds =
      payload.assignedClassIds === "all"
        ? [1, 2, 3, 4, 5]
        : [...payload.assignedClassIds];
    try {
      if (userModalState.mode === "create") {
        const targetSchoolId =
          payload.schoolId || userModalState.defaultSchoolId;
        await masterCreateCloudUser({
          schoolId: targetSchoolId,
          email: payload.email,
          fullName: payload.fullName,
          password: payload.password,
          role: payload.role,
          approved: payload.approved,
          assignedClassIds,
          customPrivileges: payload.customPrivileges,
        });
        notify(
          `"${payload.fullName}" সফলভাবে ক্লাউডে তৈরি ও যুক্ত হয়েছে`,
          "success",
        );
      } else {
        await masterUpdateCloudUser({
          userId: userModalState.user.id,
          schoolId: payload.schoolId || userModalState.user.school_id,
          email: payload.email,
          fullName: payload.fullName,
          ...(payload.password ? { password: payload.password } : {}),
          role: payload.role,
          approved: payload.approved,
          assignedClassIds,
          customPrivileges: payload.customPrivileges,
        });
        notify(
          `"${payload.fullName}"-এর তথ্য ও অ্যাক্সেস অনুমতি আপডেট হয়েছে`,
          "success",
        );
      }
      setUserModalState(null);
      await refresh();
    } catch (err) {
      setUserModalError(
        err instanceof Error ? err.message : "ব্যবহারকারী সংরক্ষণ ব্যর্থ হয়েছে",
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
        <div className="max-w-7xl mx-auto px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start justify-between gap-3 min-w-0">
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
                    {overview.source === "cloud"
                      ? "ক্লাউড লাইভ"
                      : "লোকাল ফলব্যাক"}
                  </span>
                )}
              </div>
              <h1 className="text-base sm:text-xl font-heading font-bold truncate mt-1">
                সেন্ট্রাল অ্যাডমিন প্যানেল • সকল বিদ্যালয় ব্যবস্থাপনা
              </h1>
              <p className="text-micro text-emerald-100/80 mt-0.5 truncate">
                অ্যাডমিন: {profile?.full_name || "ইউসুফ আলী"} ({user?.email})
              </p>
            </div>
            <div className="sm:hidden shrink-0">
              <DarkModeToggle variant="hero" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              aria-pressed={autoRefresh}
              title="প্রতি ৩০ সেকেন্ডে স্বয়ংক্রিয় রিফ্রেশ"
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border backdrop-blur-xs transition-all cursor-pointer whitespace-nowrap ${
                autoRefresh
                  ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-100 shadow-xs"
                  : "bg-white/[0.08] hover:bg-white/[0.16] border-white/15 text-white/90"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${autoRefresh ? "bg-emerald-400 animate-pulse" : "bg-white/45"}`}
              />
              <span>{autoRefresh ? "অটো ৩০সে চালু" : "অটো রিফ্রেশ"}</span>
            </button>

            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading || busy}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-white/95 text-xs font-semibold border border-white/15 backdrop-blur-xs transition-all disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
              <span>রিফ্রেশ</span>
            </button>

            <Link
              to="/"
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-white/95 text-xs font-semibold border border-white/15 backdrop-blur-xs transition-all whitespace-nowrap"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0"
                aria-hidden="true"
              >
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
              </svg>
              <span>হোম পেজ</span>
            </Link>

            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-400/40 text-red-100 text-xs font-semibold backdrop-blur-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5 shrink-0"
                aria-hidden="true"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>লগআউট</span>
            </button>

            <div className="hidden sm:flex items-center">
              <DarkModeToggle variant="hero" />
            </div>
          </div>
        </div>

        {/* Dedicated Central Admin Desktop Nav Menu */}
        <nav
          aria-label="সেন্ট্রাল অ্যাডমিন নেভিগেশন"
          className="hidden md:block border-t border-white/10 bg-bd-green-950/95"
        >
          <div className="max-w-7xl mx-auto px-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 py-1.5">
              {(
                [
                  { id: "overview", label: "ওভারভিউ ও বিশ্লেষণ", badge: null },
                  {
                    id: "schools",
                    label: "সকল বিদ্যালয়",
                    badge: overview?.schools.length ?? 0,
                  },
                  {
                    id: "users",
                    label: "অ্যাক্সেস নিয়ন্ত্রণ",
                    badge:
                      pendingUsersList.length > 0
                        ? pendingUsersList.length
                        : null,
                    tone: "warn" as const,
                  },
                  {
                    id: "diagnostics",
                    label: "সিঙ্ক ও রিপেয়ার",
                    badge: deadLetters.length > 0 ? deadLetters.length : null,
                    tone: "danger" as const,
                  },
                  {
                    id: "audits",
                    label: "অডিট লগ",
                    badge: overview?.audits.length ?? 0,
                  },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-heading font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-bd-green-950 shadow-xs"
                        : "text-emerald-100/85 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.badge !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-micro font-bold tabular-nums ${
                          "tone" in item && item.tone === "warn"
                            ? "bg-amber-400 text-slate-950"
                            : "tone" in item && item.tone === "danger"
                              ? "bg-rose-500 text-white"
                              : active
                                ? "bg-bd-green-800 text-white"
                                : "bg-white/15 text-white"
                        }`}
                      >
                        {toBn(item.badge)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {lastRefreshedAt && (
              <span className="text-micro text-emerald-200/80 tabular-nums shrink-0">
                সর্বশেষ সিঙ্ক:{" "}
                {lastRefreshedAt.toLocaleTimeString("bn-BD", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5 pb-24 md:pb-8 space-y-5">
        {toast && (
          <div
            role={toast.tone === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`fixed top-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-50 rounded-2xl border px-4 py-3 text-sm font-heading font-semibold shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 ${
              toast.tone === "success"
                ? "bg-emerald-950/95 border-emerald-500/50 text-emerald-100"
                : "bg-rose-950/95 border-rose-500/50 text-rose-100"
            }`}
            style={{ zIndex: 90 }}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold transition-colors"
            >
              বন্ধ
            </button>
          </div>
        )}

        {/* Tab 0: Overview & Analytics */}
        {tab === "overview" && (
          <div className="space-y-5">
            {(t?.pending_approval_schools ?? 0) > 0 && (
              <div className="rounded-2xl border border-amber-400/60 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-heading font-bold text-amber-900 dark:text-amber-200">
                    {toBn(t?.pending_approval_schools ?? 0)}টি বিদ্যালয়ের ক্লাউড
                    সিঙ্ক অনুমোদন অপেক্ষমাণ
                  </h2>
                  <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                    অনুমোদন দিলে সংশ্লিষ্ট স্কুল অ্যাডমিন সেন্ট্রাল অ্যাডমিনের অনুমতি
                    ছাড়াই নিজের বিদ্যালয়ের ডেটা ক্লাউডে সিঙ্ক করতে পারবেন।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("schools")}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-bd-green-600 text-white text-xs font-heading font-bold hover:bg-bd-green-700 transition-colors cursor-pointer"
                >
                  বিদ্যালয় অনুমোদন করুন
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
                  বিদ্যালয়ের ব্যবহারকারী
                </div>
                <div className="text-2xl font-heading font-bold text-text-primary tabular-nums mt-1">
                  {toBn(schoolUsersOnly.length)}
                </div>
                <div className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                  অপেক্ষমাণ: {toBn(t?.pending_users ?? 0)} জন
                  {centralAdminUsers.length > 0
                    ? ` • সেন্ট্রাল: ${toBn(centralAdminUsers.length)}`
                    : ""}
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
              onBulkApprovePending={() => setBulkApproveOpen(true)}
              onInspectSchool={(id) => setInspectSchoolId(id)}
              onOpenCreateSchool={() => setSchoolModal(createEmptySchoolForm())}
              onRunCloudRepair={() => void handleCloudRepair()}
              onExportCsv={handleExportCsv}
              onExportJson={handleExportJson}
            />
          </div>
        )}

        {/* Search & Quick Action Bar for Schools / Users */}
        {(tab === "schools" || tab === "users") && (
          <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base sm:text-lg font-heading font-bold text-text-primary">
              {tab === "schools"
                ? `সকল বিদ্যালয় (${toBn(overview?.schools.length ?? 0)})`
                : `ব্যবহারকারী ও অ্যাক্সেস নিয়ন্ত্রণ (${toBn(overview?.users.length ?? 0)})`}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম, আইডি, ইমেইল বা উপজেলা খুঁজুন..."
                className="w-full sm:w-64 px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-sm text-text-primary"
              />
              {tab === "schools" && (
                <button
                  type="button"
                  onClick={() => setSchoolModal(createEmptySchoolForm())}
                  className="px-3.5 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + নতুন বিদ্যালয়
                </button>
              )}
              {tab === "users" && pendingUsersList.length > 0 && (
                <button
                  type="button"
                  disabled={busy || overview?.source !== "cloud"}
                  onClick={() => setBulkApproveOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  সব অনুমোদন ({toBn(pendingUsersList.length)})
                </button>
              )}
            </div>
          </section>
        )}

        {/* Tab 1: Schools Management */}
        {tab === "schools" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", `সকল (${toBn(t?.total_schools ?? 0)})`],
                    ["active", `সক্রিয় (${toBn(t?.active_schools ?? 0)})`],
                    ["suspended", `স্থগিত (${toBn(t?.suspended_schools ?? 0)})`],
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
              <select
                aria-label="বিদ্যালয় সাজান"
                value={schoolSort}
                onChange={(e) =>
                  setSchoolSort(
                    e.target.value as "students" | "name" | "updated",
                  )
                }
                className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-xs font-semibold text-text-primary"
              >
                <option value="students">সর্বাধিক শিক্ষার্থী</option>
                <option value="name">নাম অনুযায়ী (ক–হ)</option>
                <option value="updated">সাম্প্রতিক আপডেট</option>
              </select>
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
                          <span
                            className={`text-micro px-2 py-0.5 rounded-md font-semibold ${
                              s.cloud_sync_approved === false
                                ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                                : "bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300"
                            }`}
                          >
                            {s.cloud_sync_approved === false
                              ? "সিঙ্ক অনুমোদন অপেক্ষমাণ"
                              : "ক্লাউড সিঙ্ক অনুমোদিত"}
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
                            createAdmin: false,
                            adminFullName: "",
                            adminEmail: "",
                            adminPassword: "",
                            sendVerificationEmail: true,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold hover:bg-surface-muted dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        সম্পাদনা
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectSchoolId(s.id)}
                        className="px-3 py-1.5 rounded-xl bg-bd-green-50 dark:bg-emerald-950/60 border border-bd-green-200 dark:border-emerald-800 text-bd-green-800 dark:text-emerald-200 text-xs font-semibold hover:bg-bd-green-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                      >
                        বিস্তারিত
                      </button>
                      <button
                        type="button"
                        disabled={busy || overview?.source !== "cloud"}
                        onClick={() => void handleToggleCloudSyncApproval(s)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                          s.cloud_sync_approved === false
                            ? "bg-bd-green-600 text-white hover:bg-bd-green-700"
                            : "border border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                        }`}
                      >
                        {s.cloud_sync_approved === false
                          ? "সিঙ্ক অনুমোদন করুন"
                          : "সিঙ্ক স্থগিত"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink(s.id)}
                        className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-muted dark:hover:bg-slate-800 cursor-pointer"
                      >
                        ইনভাইট লিংক
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySchoolId(s.id)}
                        className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 text-xs font-semibold text-text-secondary hover:text-text-primary hover:bg-surface-muted dark:hover:bg-slate-800 cursor-pointer"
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
          <section className="space-y-3">
            <CloudPendingReviewPanel showSchoolBadge onReviewed={refresh} />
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
              <div className="flex flex-wrap items-center gap-2">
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
                {(overview?.schools?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    disabled={busy || overview?.source !== "cloud"}
                    onClick={() => {
                      setUserModalError(null);
                      setUserModalState({
                        mode: "create",
                        defaultSchoolId:
                          userSchoolFilter !== "all"
                            ? userSchoolFilter
                            : (overview?.schools[0]?.id ?? "school"),
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    + নতুন ব্যবহারকারী
                  </button>
                )}
              </div>
            </div>
            {userSchoolFilter === "all" &&
              userStatusFilter !== "pending" &&
              !search.trim() &&
              centralAdminUsers.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-heading font-bold text-bd-green-800 dark:text-emerald-300">
                      সেন্ট্রাল সিস্টেম অ্যাডমিন (সকল বিদ্যালয় থেকে পৃথক)
                    </span>
                    <span className="text-micro px-2 py-0.5 rounded-full bg-bd-green-700 text-white font-bold tabular-nums">
                      {toBn(centralAdminUsers.length)} জন
                    </span>
                  </div>
                  {centralAdminUsers.map((ca) => (
                    <div
                      key={ca.id}
                      className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-surface-raised dark:bg-slate-900 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-heading font-bold text-sm text-text-primary">
                            {ca.full_name}
                          </span>
                          <span className="text-micro px-2 py-0.5 rounded-full bg-bd-green-700 text-white font-bold">
                            সেন্ট্রাল অ্যাডমিন
                          </span>
                        </div>
                        <div className="text-xs text-text-secondary mt-0.5 break-all">
                          {ca.email} • স্কোপ:{" "}
                          <strong>সেন্ট্রাল অ্যাডমিনিস্ট্রেশন</strong>
                        </div>
                      </div>
                      <span className="text-micro px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-bd-green-800 dark:text-emerald-300 font-semibold shrink-0">
                        পূর্ণ সিস্টেম অ্যাক্সেস
                      </span>
                    </div>
                  ))}
                </div>
              )}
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
                      <span className="font-mono">{u.school_id}</span>) •{" "}
                      <span className="font-semibold text-bd-green-800 dark:text-emerald-300 tabular-nums">
                        অনুমতি:{" "}
                        {toBn(
                          getEffectivePrivileges(
                            u.role,
                            u.custom_privileges ?? undefined,
                          ).length,
                        )}
                        /{toBn(ALL_ACCESS_PRIVILEGES.length)}
                      </span>
                    </div>
                  </div>

                  {!isMasterRow && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy || overview?.source !== "cloud"}
                        onClick={() => {
                          setUserModalError(null);
                          setUserModalState({ mode: "edit", user: u });
                        }}
                        className="px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        সম্পাদনা ও অনুমতি
                      </button>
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
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="অ্যাক্টর, রিসোর্স বা অ্যাকশন খুঁজুন..."
                  className="w-full sm:w-56 px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-xs text-text-primary"
                />
                <select
                  aria-label="অডিট বিদ্যালয় ফিল্টার"
                  value={auditSchoolFilter}
                  onChange={(e) => setAuditSchoolFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-xs font-semibold text-text-primary"
                >
                  <option value="all">সকল বিদ্যালয়</option>
                  {(overview?.schools ?? []).map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name} ({sc.id})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="অডিট কার্যক্রম ফিল্টার"
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-xs font-semibold text-text-primary"
                >
                  <option value="all">সকল কার্যক্রম</option>
                  {auditActions.map((act) => (
                    <option key={act} value={act}>
                      {act}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={filteredAudits.length === 0}
                onClick={handleExportAuditCsv}
                className="px-3.5 py-1.5 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 hover:bg-surface-muted dark:hover:bg-slate-800 text-xs font-semibold text-text-primary shrink-0 disabled:opacity-50 cursor-pointer"
              >
                অডিট CSV এক্সপোর্ট ({toBn(filteredAudits.length)})
              </button>
            </div>
            <div className="rounded-2xl border border-border-subtle dark:border-slate-800 bg-surface-raised dark:bg-slate-900 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted dark:bg-slate-800 text-text-secondary">
                    <tr>
                      <th className="px-3 py-2.5">স্কুল</th>
                      <th className="px-3 py-2.5">ব্যবহারকারী</th>
                      <th className="px-3 py-2.5">কার্যক্রম</th>
                      <th className="px-3 py-2.5">রিসোর্স</th>
                      <th className="px-3 py-2.5">সময়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle dark:divide-slate-800">
                    {filteredAudits.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono">{a.school_id}</td>
                        <td className="px-3 py-2">{a.actor_email ?? "—"}</td>
                        <td className="px-3 py-2 font-semibold">{a.action}</td>
                        <td className="px-3 py-2">
                          {a.resource_type} ({a.resource_id.slice(0, 12)})
                        </td>
                        <td className="px-3 py-2 text-text-secondary whitespace-nowrap">
                          {formatBnDateTime(a.created_at)}
                        </td>
                      </tr>
                    ))}
                    {filteredAudits.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-8 text-center text-text-secondary"
                        >
                          কোনো অডিট লগ পাওয়া যায়নি।
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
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
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 p-5 space-y-4">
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
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  গ্রাম / এলাকা
                </label>
                <input
                  type="text"
                  placeholder="যেমন: বেজখন্ড"
                  value={schoolModal.village}
                  onChange={(e) =>
                    setSchoolModal({ ...schoolModal, village: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface dark:bg-slate-800"
                />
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
              {schoolModal.mode === "create" && (
                <div className="pt-2 border-t border-border-subtle dark:border-slate-700 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-text-primary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schoolModal.createAdmin}
                      onChange={(e) =>
                        setSchoolModal({
                          ...schoolModal,
                          createAdmin: e.target.checked,
                        })
                      }
                      className="rounded border-border-subtle text-bd-green-700 focus:ring-bd-green-700"
                    />
                    <span>সাথে সাথে বিদ্যালয় অ্যাডমিন অ্যাকাউন্ট তৈরি করুন</span>
                  </label>
                  {schoolModal.createAdmin && (
                    <div className="space-y-2.5 rounded-xl bg-surface dark:bg-slate-800/60 border border-border-subtle dark:border-slate-700 p-3">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1">
                          অ্যাডমিনের পূর্ণ নাম *
                        </label>
                        <input
                          type="text"
                          placeholder="যেমন: মো. মেহেদী হাসান"
                          value={schoolModal.adminFullName}
                          onChange={(e) =>
                            setSchoolModal({
                              ...schoolModal,
                              adminFullName: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1">
                          অ্যাডমিন ইমেইল *
                        </label>
                        <input
                          type="email"
                          placeholder="admin@school.edu.bd"
                          value={schoolModal.adminEmail}
                          onChange={(e) =>
                            setSchoolModal({
                              ...schoolModal,
                              adminEmail: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs font-semibold text-text-secondary">
                            অ্যাডমিন পাসওয়ার্ড *
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setSchoolModal({
                                ...schoolModal,
                                adminPassword: generateAdminPassword(),
                              })
                            }
                            className="text-micro font-semibold text-bd-green-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            পাসওয়ার্ড তৈরি
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="কমপক্ষে ৬ অক্ষর"
                          value={schoolModal.adminPassword}
                          onChange={(e) =>
                            setSchoolModal({
                              ...schoolModal,
                              adminPassword: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-border-subtle dark:border-slate-700 bg-surface-raised dark:bg-slate-900 text-sm font-mono"
                        />
                      </div>
                      <label className="flex items-start gap-2 text-xs text-text-secondary cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={schoolModal.sendVerificationEmail}
                          onChange={(e) =>
                            setSchoolModal({
                              ...schoolModal,
                              sendVerificationEmail: e.target.checked,
                            })
                          }
                          className="mt-0.5 rounded border-border-subtle text-bd-green-700 focus:ring-bd-green-700"
                        />
                        <span>
                          ইমেইল ভেরিফিকেশন লিংক পাঠান (ভেরিফাই করলেই সরাসরি লগইন
                          পেইজে নিয়ে যাবে)
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
            {schoolModalError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200"
              >
                {schoolModalError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSchoolModalError(null);
                  setSchoolModal(null);
                }}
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

      {/* Bulk Approve Pending Users Confirmation Dialog */}
      <ConfirmDialog
        isOpen={bulkApproveOpen}
        title="সকল অপেক্ষমাণ ব্যবহারকারী অনুমোদন করবেন?"
        message={`মোট ${toBn(pendingUsersList.length)} জন অপেক্ষমাণ ব্যবহারকারীকে একসাথে সক্রিয় অনুমোদন দেওয়া হবে।`}
        confirmLabel="হ্যাঁ, সবাইকে অনুমোদন দিন"
        cancelLabel="বাতিল"
        tone="primary"
        isBusy={busy}
        onConfirm={() => void handleBulkApprovePending()}
        onCancel={() => setBulkApproveOpen(false)}
      />

      {/* School Detail Slide-Over Inspector */}
      <CentralAdminSchoolInspector
        school={inspectedSchool}
        users={overview?.users ?? []}
        onClose={() => setInspectSchoolId(null)}
        onCopyInviteLink={(id) => void handleCopyInviteLink(id)}
        onEditSchool={(s) =>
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
            createAdmin: false,
            adminFullName: "",
            adminEmail: "",
            adminPassword: "",
            sendVerificationEmail: true,
          })
        }
        onManageSchoolUsers={(schoolId) => {
          setTab("users");
          setUserSchoolFilter(schoolId);
          setUserStatusFilter("all");
        }}
        onAddUser={(schoolId) => {
          setInspectSchoolId(null);
          setUserModalError(null);
          setUserModalState({ mode: "create", defaultSchoolId: schoolId });
        }}
        onEditUser={(userId) => {
          const target = (overview?.users ?? []).find((u) => u.id === userId);
          if (!target || isPrimaryAdminEmail(target.email)) return;
          setInspectSchoolId(null);
          setUserModalError(null);
          setUserModalState({ mode: "edit", user: target });
        }}
        onDeleteUser={(userId) => {
          const target = (overview?.users ?? []).find((u) => u.id === userId);
          if (!target || isPrimaryAdminEmail(target.email)) return;
          setInspectSchoolId(null);
          setDeleteUserTarget(target);
        }}
      />

      {userModalState && (
        <Suspense fallback={null}>
          <AdminUserModal
            mode={userModalState.mode}
            initialUser={
              userModalState.mode === "edit"
                ? {
                    id: userModalState.user.id,
                    email: userModalState.user.email,
                    fullName: userModalState.user.full_name,
                    role: userModalState.user.role,
                    approved: userModalState.user.approved,
                    assignedClassIds:
                      userModalState.user.role === "admin" ||
                      userModalState.user.role === "head_teacher" ||
                      userModalState.user.role === "viewer"
                        ? "all"
                        : userModalState.user.assigned_class_ids,
                    customPrivileges:
                      userModalState.user.custom_privileges ?? undefined,
                  }
                : undefined
            }
            schoolOptions={(overview?.schools ?? []).map((sc) => ({
              id: sc.id,
              name: sc.name,
            }))}
            initialSchoolId={
              userModalState.mode === "edit"
                ? userModalState.user.school_id
                : userModalState.defaultSchoolId
            }
            isSaving={busy}
            error={userModalError}
            onClose={() => {
              if (!busy) setUserModalState(null);
            }}
            onSubmit={handleSaveMasterUser}
          />
        </Suspense>
      )}

      {/* Dedicated Central Admin Mobile Bottom Icon Navigation */}
      <nav
        aria-label="সেন্ট্রাল অ্যাডমিন মোবাইল মেনু"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-border-subtle dark:border-slate-800 bg-surface-raised/95 dark:bg-slate-950/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {[
            {
              id: "overview" as const,
              label: "ওভারভিউ",
              badge: 0,
              icon: (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="14" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                </svg>
              ),
            },
            {
              id: "schools" as const,
              label: "বিদ্যালয়",
              badge: 0,
              icon: (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 21h18" />
                  <path d="M5 21V7l7-4 7 4v14" />
                  <path d="M9 21v-6h6v6" />
                </svg>
              ),
            },
            {
              id: "users" as const,
              label: "অ্যাক্সেস",
              badge: pendingUsersList.length,
              icon: (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              ),
            },
            {
              id: "diagnostics" as const,
              label: "রিপেয়ার",
              badge: deadLetters.length,
              icon: (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                </svg>
              ),
            },
            {
              id: "audits" as const,
              label: "অডিট",
              badge: 0,
              icon: (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                  <rect x="9" y="3" width="6" height="4" rx="1" />
                  <path d="M9 12h6" />
                  <path d="M9 16h6" />
                </svg>
              ),
            },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-micro font-heading font-semibold transition-colors cursor-pointer ${
                  active
                    ? "text-bd-green-700 dark:text-emerald-400"
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-bd-green-700 dark:bg-emerald-400" />
                )}
                <span className="relative">
                  {item.icon}
                  {item.badge > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-micro font-bold flex items-center justify-center tabular-nums ${
                        item.id === "diagnostics"
                          ? "bg-bd-red-600 text-white"
                          : "bg-amber-500 text-slate-950"
                      }`}
                    >
                      {toBn(item.badge)}
                    </span>
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
