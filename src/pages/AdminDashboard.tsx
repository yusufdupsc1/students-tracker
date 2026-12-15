import { useState, useEffect, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { db } from "../db/schema";
import { can, type Role } from "../auth/policy";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import { useInFlightAction } from "../hooks/useInFlightAction";
import { generateUuidV7 } from "../domain/ids";
import {
  approveUserAuthorized,
  deleteUserAuthorized,
  listAuditLogsAuthorized,
  rejectUserAuthorized,
  updateUserRoleAndScopeAuthorized,
} from "../services";
import { ChangePasswordCard } from "../components/organisms/ChangePasswordCard";
import { TrashIcon, SlidersIcon, CheckCircleIcon } from "../components/atoms";
import { CLASS_LIST, CLASS_NAMES } from "../lib/classes";
import { toBn } from "../lib/numerals";

const ROLE_LABELS: Record<string, string> = {
  admin: "অ্যাডমিন",
  head_teacher: "প্রধান শিক্ষক",
  teacher: "শিক্ষক",
  viewer: "দর্শক",
};

const ROLE_BADGE_COLORS: Record<string, string> = {
  admin:
    "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-100 dark:border-rose-800/60",
  head_teacher:
    "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-100 dark:border-indigo-800/60",
  teacher:
    "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-100 dark:border-amber-800/60",
  viewer:
    "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-100 dark:border-emerald-800/60",
};

export default function AdminDashboard() {
  const { profile, user, actor, signOut } = useAuth();
  const navigate = useNavigate();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const schoolId = verifiedActor?.scope.schoolId ?? profile?.school_id;

  const adminEmail = profile?.email || user?.email || "admin@school.edu.bd";

  const users = useLiveQuery(
    () =>
      schoolId ? db.users.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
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
  const auditLogs = useLiveQuery(
    () =>
      verifiedActor &&
      can(verifiedActor, "read", {
        type: "audit_log",
        schoolId: verifiedActor.scope.schoolId,
      }).allow
        ? listAuditLogsAuthorized(verifiedActor).then((rows) =>
            rows.slice(0, 10),
          )
        : [],
    [verifiedActor],
  );

  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<Role>("teacher");
  const [newClassIds, setNewClassIds] = useState<number[]>([1]);
  const [deletingUser, setDeletingUser] = useState<string | null>(null);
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

  useEffect(() => {
    if (message) {
      const t = setTimeout(() => setMessage(null), 4000);
      return () => clearTimeout(t);
    }
  }, [message]);

  const pendingUsers = useMemo(
    () => (users ?? []).filter((u) => u.approved === false),
    [users],
  );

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

  const saveRoleAction = useInFlightAction(async () => {
    if (!editingUser || !verifiedActor) return;
    if (!isAdmin) {
      setMessage({
        type: "error",
        text: "শুধুমাত্র অ্যাডমিন ভূমিকা পরিবর্তন করতে পারেন।",
      });
      return;
    }
    try {
      await updateUserRoleAndScopeAuthorized(
        verifiedActor,
        editingUser,
        newRole,
        newRole === "teacher" ? newClassIds : "all",
        { opId: generateUuidV7() },
      );
      setMessage({ type: "success", text: "ভূমিকা পরিবর্তন সফল হয়েছে।" });
      setEditingUser(null);
    } catch (err) {
      setMessage({
        type: "error",
        text:
          err instanceof Error ? err.message : "ভূমিকা পরিবর্তন করতে ব্যর্থ হয়েছে।",
      });
    }
  });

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
  const handleSaveRole = (e: React.FormEvent) => {
    e.preventDefault();
    void saveRoleAction.run();
  };
  const handleDeleteUser = (e: React.FormEvent) => {
    e.preventDefault();
    void deleteUserAction.run();
  };

  const roleOptions: {
    value: Role;
    label: string;
  }[] = [
    { value: "admin", label: "অ্যাডমিন (পুরো অ্যাক্সেস)" },
    { value: "head_teacher", label: "প্রধান শিক্ষক (সব শ্রেণি)" },
    { value: "teacher", label: "শিক্ষক (নির্ধারিত শ্রেণি)" },
    { value: "viewer", label: "দর্শক (শুধু দেখার অ্যাক্সেস)" },
  ];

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

  const adminCount = userStats.admins;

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
          ড্যাশবোর্ডে ফেরতে যান
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug break-words">
            অ্যাডমিন ড্যাশবোর্ড
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-1 leading-relaxed break-words">
            ব্যবহারকারী ব্যবস্থাপনা, অনুমতি নিয়ন্ত্রণ ও সিস্টিম নিরাপত্তা
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 min-h-[38px] rounded-lg bg-rose-800 text-white text-xs sm:text-sm font-semibold hover:bg-rose-900 transition-colors whitespace-nowrap"
          >
            লগআউট
          </button>
        </div>
      </div>

      {/* Admin Account Card */}
      <div className="glass-card border border-bd-green-200 dark:border-emerald-800/40 bg-bd-green-50/40 dark:bg-emerald-950/20 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="font-heading font-bold text-bd-green-900 dark:text-emerald-400 text-sm sm:text-base leading-snug break-words">
              অ্যাডমিন অ্যাকাউন্ট ও নিরাপত্তা
            </h2>
            <p className="text-xs text-bd-green-700 dark:text-emerald-300 mt-0.5 leading-relaxed break-words">
              বর্তমান অ্যাডমিন অ্যাকাউন্ট — নিচ থেকে পাসওয়ার্ড পরিবর্তন ও নতুন শিক্ষকদের
              অনুমোদন পরিচালনা করুন
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-gray-100 dark:border-slate-800 min-w-0">
            <div className="text-xs text-gray-500 dark:text-slate-400 font-semibold">
              ইমেইল
            </div>
            <div className="text-sm font-mono font-bold text-gray-900 dark:text-slate-100 break-all mt-0.5">
              {adminEmail}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-gray-100 dark:border-slate-800 min-w-0">
            <div className="text-xs text-gray-500 dark:text-slate-400 font-semibold">
              পাসওয়ার্ড স্ট্যাটাস
            </div>
            <div className="text-sm font-mono font-bold text-emerald-700 dark:text-emerald-400 break-words mt-0.5">
              PBKDF2-SHA256 (পার-ইউজার র্যান্ডম সল্ট)
            </div>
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
            নতুন সাইন আপ করা শিক্ষকরা অ্যাডমিন অনুমোদনের আগে লগইন করতে পারবেন না।
          </p>
          <div className="space-y-2">
            {pendingUsers.map((pu) => (
              <div
                key={pu.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-800 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-slate-100">
                    {pu.fullName}
                  </div>
                  <div className="text-xs text-gray-600 dark:text-slate-400 break-all">
                    {pu.email}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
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

      <ChangePasswordCard />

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
            label: "শিক্ষক",
            value: userStats.teachers,
            cardClass:
              "bg-amber-50/80 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-800/50 text-amber-700 dark:text-amber-400",
          },
          {
            label: "দর্শক",
            value: userStats.viewers,
            cardClass:
              "bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`p-3.5 sm:p-4 rounded-xl border shadow-xs flex flex-col justify-between gap-1.5 min-w-0 ${stat.cardClass}`}
          >
            <div className="text-2xl sm:text-3xl font-heading font-extrabold tabular-nums leading-tight">
              {stat.value}
            </div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-snug break-words">
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {/* User Management */}
      <div className="glass-card rounded-2xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/50 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
          <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm sm:text-base">
            ব্যবহারকারী ব্যবস্থাপনা
          </h2>
          <p className="text-xs text-gray-500 dark:text-slate-400 leading-relaxed">
            সমস্ত নিবন্ধিত ব্যবহারকারী যারা অ্যাক্সেস করতে পারেন
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-gray-50 dark:bg-slate-800/60 border-b border-gray-100 dark:border-slate-800">
                <th className="px-6 py-3 text-xs font-semibold text-gray-600 dark:text-slate-400">
                  ইমেইল
                </th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-600 dark:text-slate-400">
                  নাম
                </th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-600 dark:text-slate-400">
                  ভূমিকা
                </th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-600 dark:text-slate-400">
                  যোগ দান
                </th>
                <th className="px-6 py-3 text-xs font-semibold text-gray-600 dark:text-slate-400 text-center">
                  অ্যাকশন
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
              {users?.map((u) => {
                const isCurrentUser = u.id === currentUserId;
                const roleColor =
                  ROLE_BADGE_COLORS[u.role] ||
                  "bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-slate-300";
                return (
                  <tr
                    key={u.id}
                    className="hover:bg-gray-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-6 py-3 text-sm text-gray-900 dark:text-slate-100 font-medium">
                      {u.email}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-700 dark:text-slate-300">
                      {u.fullName}
                    </td>
                    <td className="px-6 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${roleColor}`}
                      >
                        {ROLE_LABELS[u.role] ?? u.role}
                      </span>
                      {u.role === "teacher" && (
                        <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                          {Array.isArray(u.assignedClassIds) &&
                          u.assignedClassIds.length > 0
                            ? `(${u.assignedClassIds
                                .map((cid) => CLASS_NAMES[cid] ?? toBn(cid))
                                .join(", ")})`
                            : "(শ্রেণি বরাদ্দ নেই)"}
                        </span>
                      )}
                      {u.approved === false && (
                        <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                          অপেক্ষমাণ
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-500 dark:text-slate-400">
                      {new Date(u.createdAt).toLocaleDateString("bn-BD", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-6 py-3 text-center">
                      {editingUser === u.id ? (
                        <form
                          onSubmit={handleSaveRole}
                          className="flex flex-wrap items-center justify-center gap-2"
                        >
                          <select
                            aria-label="ভূমিকা নির্বাচন"
                            value={newRole}
                            onChange={(e) => setNewRole(e.target.value as Role)}
                            className="text-xs rounded border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100 px-2 py-1"
                          >
                            {roleOptions.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                          {newRole === "teacher" && (
                            <div
                              className="flex flex-wrap items-center gap-1.5"
                              aria-label="শ্রেণি বরাদ্দ"
                            >
                              {CLASS_LIST.map((cid) => {
                                const checked = newClassIds.includes(cid);
                                return (
                                  <label
                                    key={cid}
                                    className="inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        setNewClassIds((prev) =>
                                          e.target.checked
                                            ? [...prev, cid].sort()
                                            : prev.filter((id) => id !== cid),
                                        )
                                      }
                                    />
                                    <span>{CLASS_NAMES[cid]}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                          <button
                            type="submit"
                            disabled={saveRoleAction.inFlight}
                            className="px-2 py-1.5 rounded text-xs font-bold text-white bg-bd-green-800 hover:bg-bd-green-900 disabled:opacity-50"
                          >
                            সংরক্ষণ
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUser(null)}
                            className="px-2 py-1.5 rounded text-xs text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800"
                          >
                            বাতিল
                          </button>
                        </form>
                      ) : isCurrentUser ? (
                        <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                          <CheckCircleIcon size={12} /> আপনি
                        </span>
                      ) : (
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setDeletingUser(null);
                              setEditingUser(u.id);
                              setNewRole(u.role);
                              setNewClassIds(
                                Array.isArray(u.assignedClassIds)
                                  ? u.assignedClassIds
                                  : [1],
                              );
                            }}
                            className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-600 dark:text-slate-300"
                            title="ভূমিকা পরিবর্তন করুন"
                          >
                            <SlidersIcon size={14} />
                          </button>
                          {u.role !== "admin" || adminCount > 1 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUser(null);
                                setDeletingUser(u.id);
                              }}
                              className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                              title="ব্যবহারকারী অপসারণ করুন"
                            >
                              <TrashIcon size={14} />
                            </button>
                          ) : (
                            <button
                              disabled
                              className="p-1.5 rounded bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-600"
                              title="শেষ অ্যাডমিন অপসারণ করা যাবে না"
                            >
                              <TrashIcon
                                size={14}
                                className="text-gray-400 dark:text-slate-600"
                              />
                            </button>
                          )}
                        </div>
                      )}
                      {deletingUser === u.id && (
                        <form
                          onSubmit={handleDeleteUser}
                          className="mt-2 flex flex-wrap items-center justify-center gap-2"
                        >
                          <span className="text-xs text-rose-700 dark:text-rose-400 font-medium">
                            নিশ্চিত হন?
                          </span>
                          <button
                            type="submit"
                            disabled={deleteUserAction.inFlight}
                            className="px-2 py-1 rounded text-xs font-bold text-white bg-rose-800 hover:bg-rose-900 disabled:opacity-50"
                          >
                            হ্যাঁ, ডিলিট করুন
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingUser(null)}
                            className="px-2 py-1 rounded text-xs text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800"
                          >
                            বাতিল
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
              {(users?.length ?? 0) === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-8 text-center text-gray-500 dark:text-slate-400"
                  >
                    ব্যবহারকারী পাওয়া যায়নি।
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* System Info */}
      <div className="glass-card p-4 rounded-2xl border border-gray-100 dark:border-slate-800 bg-gray-50 dark:bg-slate-900">
        <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm mb-3">
          সিস্টিম তথ্য
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 text-xs">
          <div>
            <div className="text-gray-500 dark:text-slate-400 font-medium">
              স্কুল
            </div>
            <div className="text-gray-900 dark:text-slate-100 font-medium">
              {school?.name || "নাম রাখা হয়নি"}
            </div>
          </div>
          <div>
            <div className="text-gray-500 dark:text-slate-400 font-medium">
              ক্লাসের সংখ্যা
            </div>
            <div className="text-gray-900 dark:text-slate-100 font-medium">
              {classes?.length ?? 0}
            </div>
          </div>
          <div>
            <div className="text-gray-500 dark:text-slate-400 font-medium">
              শিক্ষার্থীর সংখ্যা
            </div>
            <div className="text-gray-900 dark:text-slate-100 font-medium">
              {students?.length ?? 0}
            </div>
          </div>
        </div>
      </div>

      {/* Audit Log Viewer */}
      {auditLogs && auditLogs.length > 0 && (
        <div className="glass-card p-4 rounded-2xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm mb-3">
            সাম্প্রতিক নিরাপত্তা অডিট লগ
          </h3>
          <div className="space-y-1.5 text-xs">
            {auditLogs.map((log) => (
              <div
                key={log.id ?? `${log.actorId}-${log.timestamp}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {log.actorRole} • {log.resourceType}:{log.action}
                  {log.resourceId ? ` (${log.resourceId})` : ""}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  {log.timestamp.slice(0, 19).replace("T", " ")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl p-3 border ${
            message.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-100 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300"
              : "bg-rose-50 dark:bg-rose-950/50 border-rose-100 dark:border-rose-800/60 text-rose-700 dark:text-rose-300"
          }`}
          role="alert"
        >
          <span className="font-semibold">
            {message.type === "success" ? "সফল!" : "ভুল!"}
          </span>{" "}
          {message.text}
        </div>
      )}
    </div>
  );
}
