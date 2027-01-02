import { db } from "../db/schema";
import {
  getSupabaseAuthConfig,
  getValidCloudAccessToken,
  invokeAdminUserSync,
} from "../lib/supabaseAuth";
import type { AccessPrivilege } from "../auth/policy";
import type { SyncOutboxRecord } from "../types";

export interface MasterSchoolRow {
  readonly id: string;
  readonly name: string;
  readonly emis: string;
  readonly contact_email?: string;
  readonly village: string;
  readonly post_office: string;
  readonly upazila: string;
  readonly district: string;
  readonly academic_year: number | null;
  readonly is_suspended: boolean;
  readonly cloud_sync_approved?: boolean;
  readonly version: number;
  readonly updated_at: string;
  readonly student_count: number;
  readonly photo_count?: number;
  readonly media_kb?: number;
  readonly user_count: number;
  readonly attendance_count: number;
  readonly fln_count: number;
  readonly mtr_count: number;
  readonly pending_submissions?: number;
}

export interface MasterUserRow {
  readonly id: string;
  readonly school_id: string;
  readonly school_name: string;
  readonly email: string;
  readonly full_name: string;
  readonly role: "admin" | "head_teacher" | "teacher" | "viewer";
  readonly approved: boolean;
  readonly assigned_class_ids: number[];
  readonly custom_privileges?: AccessPrivilege[] | null | undefined;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface MasterAuditRow {
  readonly id: string;
  readonly school_id: string;
  readonly actor_email: string | null;
  readonly action: string;
  readonly resource_type: string;
  readonly resource_id: string;
  readonly created_at: string;
}

export interface MasterTelemetry {
  readonly total_schools: number;
  readonly active_schools: number;
  readonly suspended_schools: number;
  readonly pending_approval_schools?: number;
  readonly pending_submissions?: number;
  readonly total_students: number;
  readonly total_photos?: number;
  readonly total_media_kb?: number;
  readonly total_users: number;
  readonly pending_users: number;
  readonly total_attendance: number;
  readonly total_fln: number;
  readonly total_mtr: number;
  readonly realtime_tables: number;
  readonly database_size_mb?: number;
}

export interface MasterCockpitOverview {
  readonly source: "cloud" | "local";
  readonly telemetry: MasterTelemetry;
  readonly schools: MasterSchoolRow[];
  readonly users: MasterUserRow[];
  readonly audits: MasterAuditRow[];
}

export interface MasterRepairReport {
  readonly attendance_reconciled: number;
  readonly expired_ops_purged: number;
  readonly schools_repaired: number;
  readonly repaired_at: string;
}

async function callMasterRpc<T>(
  rpcName: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) {
    throw new Error("Supabase কনফিগার করা নেই");
  }
  const token = await getValidCloudAccessToken();
  if (!token) {
    throw new Error(
      "ক্লাউড সেশন পাওয়া যায়নি — অনুগ্রহ করে মাস্টার অ্যাডমিন ইমেইল দিয়ে পুনরায় লগইন করুন।",
    );
  }
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${rpcName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      apikey: cfg.anonKey,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { message?: string; hint?: string };
      if (parsed.message) msg = parsed.message;
    } catch {
      if (text) msg = text.slice(0, 200);
    }
    throw new Error(msg);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function buildLocalCockpitFallback(): Promise<MasterCockpitOverview> {
  const [schools, students, users, att, fln, mtr, audits] = await Promise.all([
    db.school.toArray(),
    db.students.toArray(),
    db.users.toArray(),
    db.attendance.toArray(),
    db.flnPhases.toArray(),
    db.mtrRecords.toArray(),
    db.auditLogs.orderBy("timestamp").reverse().limit(40).toArray(),
  ]);

  const schoolRows: MasterSchoolRow[] = schools
    .filter((s) => s.id !== "__central__")
    .map((s) => ({
      id: s.id,
      name: s.name || "সরকারি প্রাথমিক বিদ্যালয়",
      emis: s.eiin ?? "",
      contact_email: "",
      village: s.village ?? "",
      post_office: s.postOffice ?? "",
      upazila: s.upazila ?? "",
      district: s.district ?? "",
      academic_year: s.academicYear ? Number(s.academicYear) : 2027,
      is_suspended: false,
      cloud_sync_approved: true,
      version: s.version ?? 1,
      updated_at: s.updatedAt ?? new Date().toISOString(),
      student_count: students.filter((st) => (st.schoolId || "school") === s.id)
        .length,
      user_count: users.filter((u) => (u.schoolId || "school") === s.id).length,
      attendance_count: att.filter((a) => (a.schoolId || "school") === s.id)
        .length,
      fln_count: fln.filter((f) => (f.schoolId || "school") === s.id).length,
      mtr_count: mtr.filter((m) => (m.schoolId || "school") === s.id).length,
    }));

  const schoolNameById = new Map(schoolRows.map((s) => [s.id, s.name]));
  const userRows: MasterUserRow[] = users.map((u) => ({
    id: u.id,
    school_id: u.schoolId || "school",
    school_name:
      schoolNameById.get(u.schoolId || "school") ?? u.schoolId ?? "school",
    email: u.email,
    full_name: u.fullName,
    role:
      u.role === "admin" || u.role === "teacher" || u.role === "viewer"
        ? u.role
        : "head_teacher",
    approved: Boolean(u.approved),
    assigned_class_ids:
      u.assignedClassIds === "all"
        ? [1, 2, 3, 4, 5]
        : Array.isArray(u.assignedClassIds)
          ? u.assignedClassIds
          : [],
    custom_privileges: u.customPrivileges ?? null,
    created_at: u.createdAt,
    updated_at: u.updatedAt,
  }));

  const auditRows: MasterAuditRow[] = audits.map((a) => ({
    id: String(a.id ?? a.timestamp),
    school_id: a.schoolId ?? "school",
    actor_email: a.actorId ?? null,
    action: a.action,
    resource_type: a.resourceType,
    resource_id: a.resourceId ?? "",
    created_at: a.timestamp,
  }));

  return {
    source: "local",
    telemetry: {
      total_schools: schoolRows.length,
      active_schools: schoolRows.length,
      suspended_schools: 0,
      pending_approval_schools: 0,
      total_students: students.length,
      total_users: userRows.length,
      pending_users: userRows.filter((u) => !u.approved).length,
      total_attendance: att.length,
      total_fln: fln.length,
      total_mtr: mtr.length,
      realtime_tables: 0,
      database_size_mb: 0,
    },
    schools: schoolRows,
    users: userRows,
    audits: auditRows,
  };
}

export async function fetchMasterCockpitOverview(): Promise<MasterCockpitOverview> {
  try {
    const data = await callMasterRpc<Omit<MasterCockpitOverview, "source">>(
      "master_get_cockpit_overview",
    );
    return { source: "cloud", ...data };
  } catch {
    return buildLocalCockpitFallback();
  }
}

export async function masterCreateSchool(input: {
  schoolId: string;
  name: string;
  emis?: string;
  contactEmail?: string;
  village?: string;
  upazila?: string;
  district?: string;
  academicYear?: number;
}): Promise<void> {
  await callMasterRpc("master_create_school", {
    p_school_id: input.schoolId.trim().toLowerCase(),
    p_name: input.name.trim(),
    p_emis: input.emis?.trim() ?? "",
    p_village: input.village?.trim() ?? "",
    p_upazila: input.upazila?.trim() ?? "",
    p_district: input.district?.trim() ?? "",
    p_academic_year: input.academicYear ?? 2027,
    p_contact_email: input.contactEmail?.trim().toLowerCase() ?? "",
  });
}

export async function masterUpdateSchool(input: {
  schoolId: string;
  name?: string;
  emis?: string;
  contactEmail?: string;
  village?: string;
  upazila?: string;
  district?: string;
  academicYear?: number;
  isSuspended?: boolean;
}): Promise<void> {
  await callMasterRpc("master_update_school", {
    p_school_id: input.schoolId,
    p_name: input.name ?? null,
    p_emis: input.emis ?? null,
    p_village: input.village ?? null,
    p_upazila: input.upazila ?? null,
    p_district: input.district ?? null,
    p_academic_year: input.academicYear ?? null,
    p_is_suspended:
      typeof input.isSuspended === "boolean" ? input.isSuspended : null,
    p_contact_email:
      typeof input.contactEmail === "string"
        ? input.contactEmail.trim().toLowerCase()
        : null,
  });
}

export async function masterSetSchoolSyncApproval(
  schoolId: string,
  approved: boolean,
): Promise<void> {
  await callMasterRpc("master_set_school_sync_approval", {
    p_school_id: schoolId,
    p_approved: approved,
  });
}

export async function masterDeleteSchool(schoolId: string): Promise<void> {
  await callMasterRpc("master_delete_school", { p_school_id: schoolId });
}

export async function masterManageUser(input: {
  userId: string;
  schoolId?: string;
  fullName?: string;
  role?: "admin" | "head_teacher" | "teacher" | "viewer";
  approved?: boolean;
  assignedClassIds?: number[];
  customPrivileges?: AccessPrivilege[] | null;
  clearCustomPrivileges?: boolean;
}): Promise<void> {
  try {
    await callMasterRpc("master_manage_user", {
      p_user_id: input.userId,
      p_school_id: input.schoolId ?? null,
      p_role: input.role ?? null,
      p_approved: typeof input.approved === "boolean" ? input.approved : null,
      p_assigned_class_ids: input.assignedClassIds ?? null,
      p_full_name: input.fullName ?? null,
      p_custom_privileges:
        input.customPrivileges !== undefined ? input.customPrivileges : null,
      p_clear_custom_privileges: Boolean(input.clearCustomPrivileges),
    });
  } catch (err) {
    // Graceful fallback if the 5-arg legacy RPC is still deployed on Supabase
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Could not find the function") || msg.includes("404")) {
      await callMasterRpc("master_manage_user", {
        p_user_id: input.userId,
        p_school_id: input.schoolId ?? null,
        p_role: input.role ?? null,
        p_approved: typeof input.approved === "boolean" ? input.approved : null,
        p_assigned_class_ids: input.assignedClassIds ?? null,
      });
      return;
    }
    throw err;
  }
}

export async function masterCreateCloudUser(input: {
  schoolId: string;
  email: string;
  fullName: string;
  password: string;
  role: "admin" | "head_teacher" | "teacher" | "viewer";
  approved?: boolean;
  assignedClassIds?: number[];
  customPrivileges?: AccessPrivilege[] | null;
}): Promise<void> {
  const res = await invokeAdminUserSync({
    action: "create",
    schoolId: input.schoolId,
    email: input.email,
    fullName: input.fullName,
    password: input.password,
    role: input.role,
    approved: input.approved ?? true,
    assignedClassIds: input.assignedClassIds ?? [1, 2, 3, 4, 5],
    customPrivileges: input.customPrivileges ?? null,
  });
  if (!res.ok) {
    throw new Error(
      res.reason === "function_not_deployed"
        ? "Supabase Edge Function (admin-user-sync) ডিপ্লয় করা নেই। ডিপ্লয় করার পর নতুন ইউজার তৈরি করা যাবে।"
        : res.error || "নতুন ক্লাউড ব্যবহারকারী তৈরি করা যায়নি।",
    );
  }
}

export async function masterUpdateCloudUser(input: {
  userId: string;
  schoolId?: string;
  email?: string;
  fullName?: string;
  password?: string;
  role?: "admin" | "head_teacher" | "teacher" | "viewer";
  approved?: boolean;
  assignedClassIds?: number[];
  customPrivileges?: AccessPrivilege[] | null;
}): Promise<void> {
  const res = await invokeAdminUserSync({
    action: "update",
    userId: input.userId,
    ...(input.schoolId !== undefined ? { schoolId: input.schoolId } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
    ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    ...(input.password ? { password: input.password } : {}),
    ...(input.role !== undefined ? { role: input.role } : {}),
    ...(typeof input.approved === "boolean"
      ? { approved: input.approved }
      : {}),
    ...(input.assignedClassIds !== undefined
      ? { assignedClassIds: input.assignedClassIds }
      : {}),
    ...(input.customPrivileges !== undefined
      ? { customPrivileges: input.customPrivileges }
      : {}),
  });
  if (res.ok) return;

  if (input.password) {
    throw new Error(
      res.reason === "function_not_deployed"
        ? "পাসওয়ার্ড রিসেট করতে Supabase Edge Function (admin-user-sync) ডিপ্লয় প্রয়োজন।"
        : res.error ||
            "পাসওয়ার্ড আপডেট করা যায়নি। পুনরায় লগইন করে আবার চেষ্টা করুন।",
    );
  }

  await masterManageUser({
    userId: input.userId,
    ...(input.schoolId !== undefined ? { schoolId: input.schoolId } : {}),
    ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
    ...(input.role !== undefined ? { role: input.role } : {}),
    ...(typeof input.approved === "boolean"
      ? { approved: input.approved }
      : {}),
    ...(input.assignedClassIds !== undefined
      ? { assignedClassIds: input.assignedClassIds }
      : {}),
    ...(input.customPrivileges !== undefined
      ? { customPrivileges: input.customPrivileges }
      : {}),
    ...(input.customPrivileges === null ? { clearCustomPrivileges: true } : {}),
  });
}

export async function masterDeleteUser(userId: string): Promise<void> {
  const res = await invokeAdminUserSync({ action: "delete", userId });
  if (res.ok) return;
  await callMasterRpc("master_delete_user", { p_user_id: userId });
}

export async function masterRepairCloudDatabase(): Promise<MasterRepairReport> {
  return callMasterRpc<MasterRepairReport>("master_repair_database");
}

export async function listLocalDeadLetters(): Promise<SyncOutboxRecord[]> {
  return db.syncOutbox.where("status").equals("dead").toArray();
}

export async function clearLocalDeadLetters(): Promise<number> {
  const rows = await db.syncOutbox.where("status").equals("dead").toArray();
  if (rows.length === 0) return 0;
  await db.syncOutbox.bulkDelete(rows.map((r) => r.opId));
  return rows.length;
}

export async function requeueLocalDeadLetters(): Promise<number> {
  const rows = await db.syncOutbox.where("status").equals("dead").toArray();
  if (rows.length === 0) return 0;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  await db.syncOutbox.bulkPut(
    rows.map((r) => ({
      ...r,
      status: "pending" as const,
      attempts: 0,
      lastError: undefined,
      lastErrorCode: undefined,
      nextAttemptAt: nowMs,
      updatedAt: nowIso,
    })),
  );
  return rows.length;
}
