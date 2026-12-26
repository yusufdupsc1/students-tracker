import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { db, type LocalUser } from "../db/schema";
import {
  ALL_ACCESS_PRIVILEGES,
  can,
  getEffectivePrivileges,
  type Role,
} from "../auth/policy";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import { useInFlightAction } from "../hooks/useInFlightAction";
import { generateUuidV7 } from "../domain/ids";
import {
  approveUserAuthorized,
  createUserByAdminAuthorized,
  deleteUserAuthorized,
  provisionLocalUserToCloudAuthorized,
  listAuditLogsAuthorized,
  rejectUserAuthorized,
  syncSchoolUsersFromCloud,
  updateUserByAdminAuthorized,
} from "../services";
import { ChangePasswordCard } from "../components/organisms/ChangePasswordCard";
import { AdminJarvisHud } from "../components/organisms/AdminJarvisHud";
import { AdminSyncReviewQueue } from "../components/organisms/AdminSyncReviewQueue";
import { CloudPendingReviewPanel } from "../components/organisms/CloudPendingReviewPanel";
import { AdminDatabaseStudio } from "../components/organisms/AdminDatabaseStudio";
import { AdminAuditLogPanel } from "../components/organisms/AdminAuditLogPanel";
import { AdminDataReadinessRadar } from "../components/organisms/AdminDataReadinessRadar";
import { useSyncStatus } from "../hooks/useSyncStatus";
import type { AdminUserFormPayload } from "../components/organisms/AdminUserModal";
import { TrashIcon, EditIcon, CheckCircleIcon } from "../components/atoms";
import { CLASS_NAMES } from "../lib/classes";
import { toBn } from "../lib/numerals";
import { isPrimaryAdminEmail } from "../lib/localAuth";

const AdminUserModal = lazy(() =>
  import("../components/organisms/AdminUserModal").then((m) => ({
    default: m.AdminUserModal,
  })),
);

const ROLE_LABELS: Record<string, string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  teacher: "শিক্ষক",
  viewer: "দর্শক",
};

const ROLE_BADGE_COLORS: Record<string, string> = {
  admin:
    "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60",
  head_teacher:
    "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60",
  teacher:
    "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60",
  viewer:
    "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
};

export default function AdminDashboard() {
  const { profile, user, actor, signOut } = useAuth();
  const navigate = useNavigate();
  const verifiedActor = useMemo(
    () => resolveVerifiedActor(actor, profile),
    [actor, profile],
  );
  const schoolId = verifiedActor?.scope.schoolId ?? profile?.school_id;

  const adminEmail = profile?.email || user?.email || "admin@school.edu.bd";

  const rawUsers = useLiveQuery(
    () =>
      schoolId ? db.users.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );
  const users = useMemo(
    () =>
      (rawUsers ?? []).filter(
        (u) => u.schoolId !== "__central__" && !isPrimaryAdminEmail(u.email),
      ),
    [rawUsers],
  );
  const school = useLiveQuery(
    () => (schoolId ? db.school.get(schoolId) : undefined),
    [schoolId],
  );
  const students = useLiveQuery(
    () =>
      schoolId ? db.students.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );
  const classes = useLiveQuery(
    () =>
      schoolId ? db.classes.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );
  const attendance = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : [],
    [schoolId],
  );
  const flnPhases = useLiveQuery(
    () =>
      schoolId ? db.flnPhases.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );
  const mtrRecords = useLiveQuery(
    () =>
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : [],
    [schoolId],
  );
  const sync = useSyncStatus({ actor: verifiedActor });
  const auditLogs = useLiveQuery(
    () =>
      verifiedActor &&
      can(verifiedActor, "read", {
        type: "audit_log",
        schoolId: verifiedActor.scope.schoolId,
      }).allow
        ? listAuditLogsAuthorized(verifiedActor).then((rows) =>
            rows.slice(0, 100),
          )
        : [],
    [verifiedActor],
  );

  const [userModalState, setUserModalState] = useState<
    { mode: "create" } | { mode: "edit"; user: LocalUser } | null
  >(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");
  const [copiedSchoolCode, setCopiedSchoolCode] = useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [inviteQrOpen, setInviteQrOpen] = useState(false);
  const [inviteQrDataUrl, setInviteQrDataUrl] = useState("");
  const [cloudUsersSyncing, setCloudUsersSyncing] = useState(false);
  const [provisionTarget, setProvisionTarget] = useState<LocalUser | null>(
    null,
  );
  const [provisionPassword, setProvisionPassword] = useState("");
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [provisionBusy, setProvisionBusy] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const currentUserId = user?.id;

  const isAdmin =
    verifiedActor !== null &&
    can(verifiedActor, "manage", {
      type: "users",
      schoolId: verifiedActor.scope.schoolId,
    }).allow;

  const retrySchoolSyncNow = sync.retryNow;
  const cloudSyncInFlightRef = useRef(false);
  const autoSyncedSchoolRef = useRef<string | null>(null);

  const handleSyncCloudUsers = useCallback(
    async (showFeedback = false) => {
      if (
        !verifiedActor ||
        !isAdmin ||
        !schoolId ||
        schoolId === "__central__" ||
        cloudSyncInFlightRef.current
      ) {
        return;
      }
      cloudSyncInFlightRef.current = true;
      setCloudUsersSyncing(true);
      try {
        const [res] = await Promise.all([
          syncSchoolUsersFromCloud(verifiedActor),
          showFeedback
            ? retrySchoolSyncNow().catch(() => undefined)
            : Promise.resolve(),
        ]);
        if (showFeedback) {
          if (res.ok) {
            setMessage({
              type: "success",
              text:
                res.addedCount > 0 || res.updatedCount > 0
                  ? `সম্পূর্ণ স্কুল ক্লাউড সিঙ্ক সম্পন্ন: ${toBn(res.syncedCount)} জন শিক্ষক (${toBn(res.addedCount)} জন নতুন) ও বিদ্যালয়ের সকল তথ্য হালনাগাদ হয়েছে।`
                  : `সম্পূর্ণ স্কুল ক্লাউড সিঙ্ক সম্পন্ন: ${toBn(res.syncedCount)} জন শিক্ষক ও বিদ্যালয়ের সকল তথ্য হালনাগাদ আছে।`,
            });
          } else {
            setMessage({
              type: "error",
              text: "ক্লাউড সিঙ্ক ব্যর্থ হয়েছে। ইন্টারনেট সংযোগ ও ক্লাউড সেশন পরীক্ষা করুন।",
            });
          }
        }
      } finally {
        cloudSyncInFlightRef.current = false;
        setCloudUsersSyncing(false);
      }
    },
    [verifiedActor, isAdmin, schoolId, retrySchoolSyncNow],
  );

  useEffect(() => {
    if (!verifiedActor || !isAdmin || !schoolId || schoolId === "__central__") {
      return;
    }
    if (autoSyncedSchoolRef.current === schoolId) {
      return;
    }
    autoSyncedSchoolRef.current = schoolId;
    void handleSyncCloudUsers(false);
  }, [verifiedActor, isAdmin, schoolId, handleSyncCloudUsers]);

  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(null), 4500);
      return () => clearTimeout(t);
    }
  }, [message]);

  const pendingUsers = useMemo(
    () => (users ?? []).filter((u) => u.approved === false),
    [users],
  );

  const approvedAdminCount = useMemo(
    () =>
      (users ?? []).filter((u) => u.role === "admin" && u.approved !== false)
        .length,
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...(users ?? [])]
      .filter((u) => {
        if (roleFilter !== "all" && u.role !== roleFilter) return false;
        if (q) {
          const matchName = u.fullName.toLowerCase().includes(q);
          const matchEmail = u.email.toLowerCase().includes(q);
          if (!matchName && !matchEmail) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.role === "admin" && b.role !== "admin") return -1;
        if (b.role === "admin" && a.role !== "admin") return 1;
        return a.fullName.localeCompare(b.fullName, "bn");
      });
  }, [users, searchQuery, roleFilter]);

  const approveAction = useInFlightAction(async (userId: string) => {
    if (!verifiedActor || !isAdmin) return;
    try {
      await approveUserAuthorized(verifiedActor, userId, {
        opId: generateUuidV7(),
      });
      setMessage({ type: "success", text: "ব্যবহারকারী অনুমোদিত হয়েছে।" });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "অনুমোদন করতে সমস্যা হয়েছে।",
      });
    }
  });

  const rejectAction = useInFlightAction(async (userId: string) => {
    if (!verifiedActor || !isAdmin) return;
    try {
      await rejectUserAuthorized(verifiedActor, userId, {
        opId: generateUuidV7(),
      });
      setMessage({ type: "success", text: "অপেক্ষমাণ আবেদন বাতিল করা হয়েছে।" });
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error ? err.message : "আবেদন বাতিল করতে সমস্যা হয়েছে।",
      });
    }
  });

  const saveUserAction = useInFlightAction(
    async (payload: AdminUserFormPayload) => {
      if (!verifiedActor || !isAdmin || !userModalState) return;
      setModalError(null);
      try {
        if (userModalState.mode === "create") {
          const created = await createUserByAdminAuthorized(
            verifiedActor,
            {
              email: payload.email,
              fullName: payload.fullName,
              password: payload.password,
              role: payload.role,
              assignedClassIds: payload.assignedClassIds,
              customPrivileges: payload.customPrivileges,
              approved: payload.approved,
            },
            { opId: generateUuidV7() },
          );
          setMessage({
            type: "success",
            text: created.cloudSynced
              ? `${payload.fullName} (${ROLE_LABELS[payload.role] ?? payload.role}) সফলভাবে তৈরি ও ক্লাউডে সিঙ্ক হয়েছে।`
              : `${payload.fullName} লোকালি তৈরি হয়েছে। ক্লাউডে পাঠাতে "ক্লাউডে পাঠান" বাটনে ক্লিক করুন।`,
          });
        } else {
          await updateUserByAdminAuthorized(
            verifiedActor,
            userModalState.user.id,
            {
              email: payload.email,
              fullName: payload.fullName,
              ...(payload.password ? { password: payload.password } : {}),
              role: payload.role,
              assignedClassIds: payload.assignedClassIds,
              customPrivileges: payload.customPrivileges,
              approved: payload.approved,
            },
            {
              expectedVersion: userModalState.user.version,
              opId: generateUuidV7(),
            },
          );
          setMessage({
            type: "success",
            text: `${payload.fullName}-এর তথ্য ও অ্যাক্সেস অনুমতি হালনাগাদ হয়েছে।`,
          });
        }
        setUserModalState(null);
      } catch (err) {
        setModalError(
          err instanceof Error
            ? err.message
            : "ব্যবহারকারী সংরক্ষণ করতে ব্যর্থ হয়েছে।",
        );
      }
    },
  );

  const deleteUserAction = useInFlightAction(async () => {
    if (!deletingUser || !verifiedActor) return;
    try {
      await deleteUserAuthorized(verifiedActor, deletingUser, {
        opId: generateUuidV7(),
      });
      setMessage({ type: "success", text: "ব্যবহারকারী অপসারণ সফল হয়েছে।" });
      setDeletingUser(null);
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "ব্যবহারকারী অপসারণ করতে ব্যর্থ হয়েছে।",
      });
    }
  });

  const handleApproveUser = (userId: string) => approveAction.run(userId);
  const handleRejectUser = (userId: string) => rejectAction.run(userId);
  const handleProvisionToCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedActor || !isAdmin || !provisionTarget) return;
    if (provisionPassword.length < 8) {
      setProvisionError("কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন।");
      return;
    }
    setProvisionBusy(true);
    setProvisionError(null);
    try {
      const res = await provisionLocalUserToCloudAuthorized(
        verifiedActor,
        provisionTarget.id,
        provisionPassword,
      );
      if (!res.ok) {
        setProvisionError(res.error ?? "ক্লাউডে পাঠানো যায়নি।");
        return;
      }
      setMessage({
        type: "success",
        text: `${provisionTarget.fullName} সফলভাবে ক্লাউডে সিঙ্ক হয়েছে এবং এখন সেন্ট্রাল অ্যাডমিনে দেখা যাবে।`,
      });
      setProvisionTarget(null);
      setProvisionPassword("");
    } catch (err) {
      setProvisionError(
        err instanceof Error ? err.message : "ক্লাউডে পাঠাতে সমস্যা হয়েছে।",
      );
    } finally {
      setProvisionBusy(false);
    }
  };

  const handleDeleteUser = (e: React.FormEvent) => {
    e.preventDefault();
    void deleteUserAction.run();
  };

  const userStats = useMemo(() => {
    if (!users) return { total: 0, admins: 0, teachers: 0, viewers: 0 };
    return {
      total: users.length,
      admins: users.filter((u) => u.role === "admin").length,
      teachers: users.filter(
        (u) => u.role === "teacher" || u.role === "head_teacher",
      ).length,
      viewers: users.filter((u) => u.role === "viewer").length,
    };
  }, [users]);

  if (!isAdmin) {
    return (
      <div
        className="glass-card rounded-2xl border border-rose-100 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-6 sm:p-10 text-center shadow-sm"
        role="alert"
      >
        <h2 className="font-heading font-bold text-rose-900 dark:text-rose-200 text-lg sm:text-xl mb-2">
          অ্যাক্সেস নেই
        </h2>
        <p className="text-rose-700 dark:text-rose-300 mb-6">
          শুধুমাত্র অ্যাডমিন এই পৃষ্ঠাটি ব্যবহার করতে পারবেন।
        </p>
        <button
          type="button"
          onClick={() => {
            void navigate("/app");
          }}
          className="px-4 py-2 rounded-xl bg-rose-800 text-white text-sm font-semibold hover:bg-rose-900 transition-colors"
        >
          ড্যাশবোর্ডে ফেরত যান
        </button>
      </div>
    );
  }

  function formatClassScope(u: LocalUser): string {
    if (u.assignedClassIds === "all") return "সব শ্রেণি (১ম–৫ম)";
    if (Array.isArray(u.assignedClassIds) && u.assignedClassIds.length > 0) {
      return u.assignedClassIds
        .map((cid) => CLASS_NAMES[cid] ?? toBn(cid))
        .join(", ");
    }
    if (u.role !== "teacher") return "সব শ্রেণি (১ম–৫ম)";
    return "শ্রেণি বরাদ্দ নেই";
  }

  return (
    <div className="space-y-6">
      {/* JARVIS Live Telemetry Command Cockpit HUD */}
      <AdminJarvisHud
        schoolName={school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
        adminName={profile?.full_name || "অ্যাডমিন"}
        adminEmail={adminEmail}
        counts={sync.counts}
        runtime={sync.runtime}
        studentCount={students?.length ?? 0}
        classCount={classes?.length ?? 0}
        userCount={users?.length ?? 0}
        pendingUserCount={pendingUsers.length}
        onOpenCreateUser={() => {
          setModalError(null);
          setDeletingUser(null);
          setUserModalState({ mode: "create" });
        }}
        onJumpToReviewQueue={() => {
          document
            .getElementById("admin-sync-review-queue")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onSignOut={() => void signOut()}
      />

      {/* Selective Sync Review & Approval Queue (Admin-Only Push) */}
      {schoolId && schoolId !== "__central__" && (
        <CloudPendingReviewPanel
          schoolId={schoolId}
          onReviewed={() => {
            void retrySchoolSyncNow();
          }}
        />
      )}

      <AdminSyncReviewQueue
        outboxItems={sync.outboxItems}
        users={users ?? []}
        classes={classes ?? []}
        runtime={sync.runtime}
        onSyncSelected={sync.syncSelected}
        onDiscardSelected={sync.discardSelected}
      />

      {/* Admin-Only Selective Database Studio (Manual Edit / Term Marks Reset / Bulk Delete) */}
      <AdminDatabaseStudio actor={verifiedActor} classes={classes ?? []} />

      {/* High-ROI School Data Intelligence & Readiness Radar */}
      <AdminDataReadinessRadar
        classes={classes ?? []}
        students={students ?? []}
        attendance={attendance ?? []}
        flnPhases={flnPhases ?? []}
        mtrRecords={mtrRecords ?? []}
      />

      {message && (
        <div
          className={`rounded-xl p-3.5 border text-xs sm:text-sm ${
            message.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200"
          }`}
          role="alert"
        >
          <span className="font-bold">
            {message.type === "success" ? "সফল!" : "ত্রুটি!"}
          </span>{" "}
          {message.text}
        </div>
      )}

      {/* Admin Account Card */}
      <div className="glass-card border border-bd-green-200 dark:border-emerald-800/40 bg-bd-green-50/40 dark:bg-emerald-950/20 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="mb-4">
          <h2 className="font-heading font-bold text-bd-green-900 dark:text-emerald-300 text-sm sm:text-base leading-snug break-words">
            বর্তমান অ্যাডমিন অ্যাকাউন্ট ও নিরাপত্তা
          </h2>
          <p className="text-xs text-bd-green-700 dark:text-emerald-300/90 mt-0.5 leading-relaxed break-words">
            সকল ব্যবহারকারীর পাসওয়ার্ড PBKDF2-SHA256 পার-ইউজার র্যান্ডম সল্ট দিয়ে
            সুরক্ষিত
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
              ইমেইল
            </div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 break-all mt-0.5">
              {adminEmail}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 min-w-0">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
              পাসওয়ার্ড নিরাপত্তা
            </div>
            <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 break-words mt-0.5">
              <span className="font-mono">PBKDF2-SHA256</span>{" "}
              <span>(পার-ইউজার র্যান্ডম সল্ট)</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 min-w-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                  স্কুল কোড ও শিক্ষক ইনভাইট
                </div>
                <div className="text-sm font-mono font-bold text-bd-green-800 dark:text-emerald-300 break-all mt-0.5">
                  {schoolId || "school"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const code = schoolId || "school";
                  void navigator.clipboard?.writeText(code).then(() => {
                    setCopiedSchoolCode(true);
                    setTimeout(() => setCopiedSchoolCode(false), 2000);
                  });
                }}
                className="shrink-0 min-h-9 px-2.5 py-1.5 rounded-lg bg-bd-green-50 dark:bg-emerald-950/60 border border-bd-green-200 dark:border-emerald-800/60 text-xs font-heading font-bold text-bd-green-800 dark:text-emerald-300 hover:bg-bd-green-100 dark:hover:bg-emerald-900/60 transition-colors"
              >
                {copiedSchoolCode ? "কপি হয়েছে" : "কোড কপি"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const code = schoolId || "school";
                  const inviteUrl = `${window.location.origin}/signup?school=${encodeURIComponent(code)}`;
                  void navigator.clipboard?.writeText(inviteUrl).then(() => {
                    setCopiedInviteLink(true);
                    setTimeout(() => setCopiedInviteLink(false), 2200);
                  });
                }}
                className="min-h-8 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-heading font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                {copiedInviteLink ? "লিংক কপি হয়েছে" : "ইনভাইট লিংক"}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `${school?.name || "আমাদের বিদ্যালয়"}-এর ডিজিটাল পোর্টালে (BD-GPS) সহকারী শিক্ষক হিসেবে যোগ দিন:\n${typeof window !== "undefined" ? window.location.origin : "https://bdgps.vercel.app"}/signup?school=${encodeURIComponent(schoolId || "school")}`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center min-h-8 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-heading font-semibold transition-colors"
              >
                WhatsApp শেয়ার
              </a>
              <button
                type="button"
                onClick={() => {
                  const code = schoolId || "school";
                  const inviteUrl = `${window.location.origin}/signup?school=${encodeURIComponent(code)}`;
                  setInviteQrOpen(true);
                  void import("qrcode")
                    .then((qr) =>
                      qr.toDataURL(inviteUrl, {
                        width: 220,
                        margin: 2,
                        color: { dark: "#064e3b", light: "#ffffff" },
                      }),
                    )
                    .then((url) => setInviteQrDataUrl(url))
                    .catch(() => setInviteQrDataUrl(""));
                }}
                className="min-h-8 px-2.5 py-1 rounded-lg border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-semibold hover:bg-bd-green-50 dark:hover:bg-emerald-950/60 transition-colors"
              >
                QR কোড
              </button>
            </div>
            {inviteQrOpen && (
              <div className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-3 flex flex-col items-center gap-2 text-center">
                {inviteQrDataUrl ? (
                  <img
                    src={inviteQrDataUrl}
                    alt="শিক্ষক ইনভাইট QR কোড"
                    width={168}
                    height={168}
                    className="rounded-lg bg-white p-1.5 shadow-xs"
                  />
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    QR কোড তৈরি হচ্ছে…
                  </div>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  সহকারী শিক্ষকরা এই QR স্ক্যান করে সরাসরি আপনার বিদ্যালয়ে সাইন আপ
                  করতে পারবেন।
                </p>
                <button
                  type="button"
                  onClick={() => setInviteQrOpen(false)}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  বন্ধ করুন
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pending Teacher Approvals */}
      {pendingUsers.length > 0 && (
        <div className="glass-card rounded-2xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 sm:p-6 shadow-sm">
          <h2 className="font-heading font-bold text-amber-950 dark:text-amber-200 text-sm sm:text-base mb-1">
            অনুমোদনের অপেক্ষায় ({pendingUsers.length} জন শিক্ষক)
          </h2>
          <p className="text-xs text-amber-900 dark:text-amber-300 mb-3">
            নতুন সাইন আপ করা ব্যবহারকারীরা অ্যাডমিন অনুমোদনের আগে লগইন করতে পারবেন
            না।
          </p>
          <div className="space-y-2">
            {pendingUsers.map((pu) => (
              <div
                key={pu.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-800 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {pu.fullName}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 break-all">
                    {pu.email}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={approveAction.inFlight || rejectAction.inFlight}
                    onClick={() => void handleApproveUser(pu.id)}
                    className="px-3 py-1.5 rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    অনুমোদন করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setUserModalState({ mode: "edit", user: pu });
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
                  >
                    অনুমতি সেট করুন
                  </button>
                  <button
                    type="button"
                    disabled={approveAction.inFlight || rejectAction.inFlight}
                    onClick={() => void handleRejectUser(pu.id)}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    বাতিল
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          {
            label: "মোট ব্যবহারকারী",
            value: userStats.total,
            cardClass:
              "bg-slate-50/90 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-slate-100",
          },
          {
            label: "অ্যাডমিন",
            value: userStats.admins,
            cardClass:
              "bg-rose-50/80 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-800/50 text-rose-700 dark:text-rose-400",
          },
          {
            label: "শিক্ষক ও প্রধান শিক্ষক",
            value: userStats.teachers,
            cardClass:
              "bg-amber-50/80 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/50 text-amber-800 dark:text-amber-300",
          },
          {
            label: "দর্শক",
            value: userStats.viewers,
            cardClass:
              "bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`p-3.5 sm:p-4 rounded-xl border shadow-xs flex flex-col justify-between gap-1.5 min-w-0 ${stat.cardClass}`}
          >
            <div className="text-2xl sm:text-3xl font-heading font-extrabold tabular-nums leading-tight">
              {toBn(stat.value)}
            </div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-snug break-words">
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {/* User Management */}
      <div className="glass-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-heading font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                ব্যবহারকারী ও অ্যাডমিন তালিকা ({toBn(filteredUsers.length)})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                নাম, ইমেইল, পাসওয়ার্ড, শ্রেণি পরিসর ও নির্বাচিত অ্যাক্সেস অনুমতি
                সম্পাদনা করুন
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={cloudUsersSyncing}
                onClick={() => void handleSyncCloudUsers(true)}
                className="shrink-0 min-h-9 px-3 py-1.5 rounded-xl border border-bd-green-200 dark:border-emerald-800/60 bg-bd-green-50 dark:bg-emerald-950/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-bold hover:bg-bd-green-100 dark:hover:bg-emerald-900/60 transition-colors disabled:opacity-60"
              >
                {cloudUsersSyncing ? "সিঙ্ক হচ্ছে…" : "সম্পূর্ণ স্কুল সিঙ্ক"}
              </button>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="নাম বা ইমেইল খুঁজুন…"
                aria-label="নাম বা ইমেইল খুঁজুন"
                className="w-full sm:w-56 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { k: "all", label: "সবাই" },
                { k: "admin", label: "অ্যাডমিন" },
                { k: "head_teacher", label: "প্রধান শিক্ষক" },
                { k: "teacher", label: "শিক্ষক" },
                { k: "viewer", label: "দর্শক" },
              ] as const
            ).map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => setRoleFilter(f.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-colors ${
                  roleFilter === f.k
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile / Tablet Responsive Card List */}
        <div className="lg:hidden divide-y divide-slate-200/80 dark:divide-slate-800">
          {filteredUsers.map((u) => {
            const isCurrentUser = u.id === currentUserId;
            const roleColor =
              ROLE_BADGE_COLORS[u.role] ||
              "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300";
            const effPrivs = getEffectivePrivileges(u.role, u.customPrivileges);
            const canDelete =
              !isCurrentUser &&
              (u.role !== "admin" ||
                u.approved === false ||
                approvedAdminCount > 1);

            return (
              <div key={u.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-heading font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {u.fullName}
                      </span>
                      {isCurrentUser && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                          <CheckCircleIcon size={11} /> আপনি
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 break-all mt-0.5">
                      {u.email}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleColor}`}
                  >
                    {ROLE_LABELS[u.role] ?? u.role}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                    শ্রেণি: {formatClassScope(u)}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-200 font-semibold tabular-nums">
                    অনুমতি: {toBn(effPrivs.length)}/
                    {toBn(ALL_ACCESS_PRIVILEGES.length)}
                  </span>
                  {u.approved === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-semibold">
                      অপেক্ষমাণ
                    </span>
                  )}
                  {u.cloudSynced === true && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold">
                      ক্লাউডে সিঙ্কড
                    </span>
                  )}
                  {u.cloudSynced === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 font-semibold">
                      শুধু লোকাল
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {u.cloudSynced === false && (
                    <button
                      type="button"
                      onClick={() => {
                        setProvisionTarget(u);
                        setProvisionPassword("");
                        setProvisionError(null);
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors"
                    >
                      ক্লাউডে পাঠান
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setDeletingUser(null);
                      setUserModalState({ mode: "edit", user: u });
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-bd-green-900 dark:text-emerald-200 text-xs font-heading font-semibold hover:bg-emerald-100 transition-colors"
                  >
                    <EditIcon size={13} />
                    <span>সম্পাদনা ও অনুমতি</span>
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeletingUser(u.id)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <TrashIcon size={13} />
                      <span>মুছুন</span>
                    </button>
                  )}
                </div>

                {deletingUser === u.id && (
                  <form
                    onSubmit={handleDeleteUser}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2.5"
                  >
                    <span className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                      এই অ্যাকাউন্টটি স্থায়ীভাবে মুছে ফেলবেন?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={deleteUserAction.inFlight}
                        className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-rose-800 hover:bg-rose-900 disabled:opacity-50"
                      >
                        হ্যাঁ, মুছুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingUser(null)}
                        className="px-3 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800"
                      >
                        বাতিল
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
          {filteredUsers.length === 0 && (
            <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              কোনো ব্যবহারকারী পাওয়া যায়নি।
            </p>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200/80 dark:border-slate-800">
                <th className="px-5 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  ব্যবহারকারী ও ইমেইল
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  ভূমিকা ও শ্রেণি
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  অ্যাক্সেস অনুমতি
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  যোগদান
                </th>
                <th className="px-5 py-3 text-xs font-semibold text-slate-600 dark:text-slate-400 text-right">
                  অ্যাকশন
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const isCurrentUser = u.id === currentUserId;
                const roleColor =
                  ROLE_BADGE_COLORS[u.role] ||
                  "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300";
                const effPrivs = getEffectivePrivileges(
                  u.role,
                  u.customPrivileges,
                );
                const canDelete =
                  !isCurrentUser &&
                  (u.role !== "admin" ||
                    u.approved === false ||
                    approvedAdminCount > 1);

                return (
                  <tr
                    key={u.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-heading font-bold text-slate-900 dark:text-slate-100">
                          {u.fullName}
                        </span>
                        {isCurrentUser && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                            <CheckCircleIcon size={11} /> আপনি
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleColor}`}
                        >
                          {ROLE_LABELS[u.role] ?? u.role}
                        </span>
                        {u.approved === false && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                            অপেক্ষমাণ
                          </span>
                        )}
                        {u.cloudSynced === false && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                            শুধু লোকাল
                          </span>
                        )}
                        {u.cloudSynced === true && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            ক্লাউডে সিঙ্কড
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {formatClassScope(u)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-bd-green-900 dark:text-emerald-200 text-xs font-heading font-bold tabular-nums">
                        {effPrivs.length === ALL_ACCESS_PRIVILEGES.length
                          ? `সম্পূর্ণ (${toBn(effPrivs.length)}/${toBn(ALL_ACCESS_PRIVILEGES.length)})`
                          : `নির্বাচিত (${toBn(effPrivs.length)}/${toBn(ALL_ACCESS_PRIVILEGES.length)})`}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(u.createdAt).toLocaleDateString("bn-BD", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {deletingUser === u.id ? (
                        <form
                          onSubmit={handleDeleteUser}
                          className="inline-flex items-center justify-end gap-1.5"
                        >
                          <span className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                            নিশ্চিত?
                          </span>
                          <button
                            type="submit"
                            disabled={deleteUserAction.inFlight}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-rose-800 hover:bg-rose-900 disabled:opacity-50"
                          >
                            হ্যাঁ, মুছুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingUser(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            বাতিল
                          </button>
                        </form>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {u.cloudSynced === false && (
                            <button
                              type="button"
                              onClick={() => {
                                setProvisionTarget(u);
                                setProvisionPassword("");
                                setProvisionError(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors"
                              title="লোকাল শিক্ষককে Supabase ক্লাউডে সিঙ্ক করুন"
                            >
                              ক্লাউডে পাঠান
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setDeletingUser(null);
                              setUserModalState({ mode: "edit", user: u });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-bd-green-900 dark:text-emerald-200 hover:bg-emerald-100 text-xs font-heading font-semibold transition-colors"
                            title="তথ্য, পাসওয়ার্ড ও অনুমতি সম্পাদনা"
                          >
                            <EditIcon size={13} />
                            <span>সম্পাদনা</span>
                          </button>
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => setDeletingUser(u.id)}
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/70 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer"
                              title="ব্যবহারকারী অপসারণ করুন"
                            >
                              <TrashIcon size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600"
                              title={
                                isCurrentUser
                                  ? "নিজের অ্যাকাউন্ট মুছা যাবে না"
                                  : "শেষ অ্যাডমিন অপসারণ করা যাবে না"
                              }
                            >
                              <TrashIcon size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    কোনো ব্যবহারকারী পাওয়া যায়নি।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ChangePasswordCard />

      {/* System Info */}
      <div className="glass-card p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
        <h3 className="font-heading font-bold text-slate-900 dark:text-slate-100 text-sm mb-3">
          সিস্টেম তথ্য
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              বিদ্যালয়
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold mt-0.5">
              {school?.name || "নাম রাখা হয়নি"}
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              শ্রেণির সংখ্যা
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold tabular-nums mt-0.5">
              {toBn(classes?.length ?? 0)} টি
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              শিক্ষার্থীর সংখ্যা
            </div>
            <div className="text-slate-900 dark:text-slate-100 font-semibold tabular-nums mt-0.5">
              {toBn(students?.length ?? 0)} জন
            </div>
          </div>
        </div>
      </div>

      {/* Security & Activity Audit Log Panel */}
      <AdminAuditLogPanel logs={auditLogs ?? []} users={users ?? []} />

      {/* Add / Edit User & Admin Modal */}
      {provisionTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ক্লাউডে শিক্ষক সিঙ্ক করুন"
          className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
        >
          <form
            onSubmit={(e) => {
              void handleProvisionToCloud(e);
            }}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-heading font-bold text-slate-900 dark:text-slate-100">
                ক্লাউডে পাঠান — {provisionTarget.fullName}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {provisionTarget.email} অ্যাকাউন্টটি Supabase ক্লাউডে তৈরি করে
                সেন্ট্রাল অ্যাডমিনে সিঙ্ক করা হবে। এই শিক্ষকের লগইনের জন্য একটি
                প্রাথমিক পাসওয়ার্ড দিন।
              </p>
            </div>
            {provisionError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200"
              >
                {provisionError}
              </div>
            )}
            <div>
              <label
                htmlFor="provision-cloud-password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                প্রাথমিক পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *
              </label>
              <input
                id="provision-cloud-password"
                type="text"
                required
                minLength={8}
                value={provisionPassword}
                onChange={(e) => setProvisionPassword(e.target.value)}
                placeholder="যেমন: Teacher@2027"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-bd-green-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={provisionBusy}
                onClick={() => setProvisionTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={provisionBusy}
                className="px-4 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold disabled:opacity-50"
              >
                {provisionBusy ? "সিঙ্ক হচ্ছে…" : "ক্লাউডে সিঙ্ক করুন"}
              </button>
            </div>
          </form>
        </div>
      )}

      {userModalState && (
        <Suspense fallback={null}>
          <AdminUserModal
            mode={userModalState.mode}
            initialUser={
              userModalState.mode === "edit" ? userModalState.user : undefined
            }
            isSaving={saveUserAction.inFlight}
            error={modalError}
            isLastApprovedAdmin={
              userModalState.mode === "edit" &&
              userModalState.user.role === "admin" &&
              userModalState.user.approved !== false &&
              approvedAdminCount <= 1
            }
            onClose={() => {
              setModalError(null);
              setUserModalState(null);
            }}
            onSubmit={async (payload) => {
              await saveUserAction.run(payload);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
