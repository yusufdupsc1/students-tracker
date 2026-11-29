import { db, type AuditLogRow, type LocalUser } from "../db/schema";
import { assertCan, type Actor, type Role } from "../auth/policy";
import { unwrapResult, validateUserRecord } from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";

function sanitizeClassAssignments(
  role: Role,
  assignedClassIds?: readonly number[] | "all",
): number[] | "all" {
  if (role === "admin" || role === "head_teacher" || role === "viewer") {
    return "all";
  }
  return Array.isArray(assignedClassIds) ? [...assignedClassIds] : [];
}

function countApprovedAdmins(users: readonly LocalUser[]): number {
  return users.filter((u) => u.role === "admin" && u.approved !== false).length;
}

export async function listUsersAuthorized(actor: Actor): Promise<LocalUser[]> {
  assertCan(actor, "read", { type: "users", schoolId: actor.scope.schoolId });
  const repo = createScopedRepositories(actor.scope);
  return repo.users.list();
}

export async function listAuditLogsAuthorized(
  actor: Actor,
): Promise<AuditLogRow[]> {
  assertCan(actor, "read", {
    type: "audit_log",
    schoolId: actor.scope.schoolId,
  });
  const repo = createScopedRepositories(actor.scope);
  return repo.auditLogs.list();
}

export async function approveUserAuthorized(
  actor: Actor,
  userId: string,
  options?: { role?: Role; assignedClassIds?: readonly number[] | "all" },
): Promise<LocalUser> {
  assertCan(actor, "manage", {
    type: "users",
    schoolId: actor.scope.schoolId,
    resourceId: userId,
  });

  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.users.get(userId);
  if (!existing) throw new Error("ব্যবহারকারী পাওয়া যায়নি");

  const nextRole: Role = options?.role ?? existing.role;
  const nextClasses = sanitizeClassAssignments(
    nextRole,
    options?.assignedClassIds ?? existing.assignedClassIds,
  );
  const updated: LocalUser = {
    ...existing,
    role: nextRole,
    approved: true,
    assignedClassIds: nextClasses,
    updatedAt: new Date().toISOString(),
  };
  unwrapResult(validateUserRecord(updated), "userService.approve");

  await db.transaction("rw", [db.users, db.auditLogs], async () => {
    await repo.users.put(updated);
    await appendAuditEntry({
      actor,
      action: "manage",
      resourceType: "users",
      resourceId: userId,
      before: existing,
      after: updated,
    });
  });

  return updated;
}

export async function rejectUserAuthorized(
  actor: Actor,
  userId: string,
): Promise<void> {
  assertCan(actor, "manage", {
    type: "users",
    schoolId: actor.scope.schoolId,
    resourceId: userId,
  });
  if (userId === actor.userId) {
    throw new Error("নিজের অ্যাকাউন্ট বাতিল করা যাবে না");
  }

  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.users.get(userId);
  if (!existing) throw new Error("ব্যবহারকারী পাওয়া যায়নি");
  const allUsers = await repo.users.list();
  if (
    existing.role === "admin" &&
    existing.approved !== false &&
    countApprovedAdmins(allUsers) <= 1
  ) {
    throw new Error("সর্বশেষ অ্যাডমিন অ্যাকাউন্ট মোছা যাবে না");
  }

  await db.transaction("rw", [db.users, db.auditLogs], async () => {
    await repo.users.delete(userId);
    await appendAuditEntry({
      actor,
      action: "manage",
      resourceType: "users",
      resourceId: userId,
      before: existing,
      after: null,
    });
  });
}

export async function updateUserRoleAndScopeAuthorized(
  actor: Actor,
  userId: string,
  nextRole: Role,
  nextClassIds?: readonly number[] | "all",
): Promise<LocalUser> {
  assertCan(actor, "manage", {
    type: "users",
    schoolId: actor.scope.schoolId,
    resourceId: userId,
  });

  const repo = createScopedRepositories(actor.scope);
  const allUsers = await repo.users.list();
  const existing = allUsers.find((u) => u.id === userId);
  if (!existing) throw new Error("ব্যবহারকারী পাওয়া যায়নি");

  if (
    existing.role === "admin" &&
    existing.approved !== false &&
    nextRole !== "admin" &&
    countApprovedAdmins(allUsers) <= 1
  ) {
    throw new Error("সর্বশেষ অ্যাডমিনের ভূমিকা পরিবর্তন করা যাবে না");
  }

  const updated: LocalUser = {
    ...existing,
    role: nextRole,
    assignedClassIds: sanitizeClassAssignments(
      nextRole,
      nextClassIds ?? existing.assignedClassIds,
    ),
    updatedAt: new Date().toISOString(),
  };
  unwrapResult(validateUserRecord(updated), "userService.updateRoleAndScope");

  await db.transaction("rw", [db.users, db.auditLogs], async () => {
    await repo.users.put(updated);
    await appendAuditEntry({
      actor,
      action: "manage",
      resourceType: "users",
      resourceId: userId,
      before: existing,
      after: updated,
    });
  });

  return updated;
}

export async function deleteUserAuthorized(
  actor: Actor,
  userId: string,
): Promise<void> {
  return rejectUserAuthorized(actor, userId);
}
