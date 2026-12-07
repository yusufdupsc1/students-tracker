import { db, type AuditLogRow, type LocalUser } from "../db/schema";
import { assertCan, type Actor, type Role } from "../auth/policy";
import { unwrapResult, validateUserRecord } from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import { runLoggedServiceCall } from "./serviceLogger";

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

export async function listUsers(actor: Actor): Promise<LocalUser[]> {
  return runLoggedServiceCall({
    actor,
    operation: "listUsers",
    meta: { entity: "user" },
    fn: async () => {
      assertCan(actor, "read", {
        type: "users",
        schoolId: actor.scope.schoolId,
      });
      const repo = createScopedRepositories(actor.scope);
      return repo.users.list();
    },
  });
}

export const listUsersAuthorized = listUsers;

export async function listAuditLogs(actor: Actor): Promise<AuditLogRow[]> {
  return runLoggedServiceCall({
    actor,
    operation: "listAuditLogs",
    meta: { entity: "audit_log" },
    fn: async () => {
      assertCan(actor, "read", {
        type: "audit_log",
        schoolId: actor.scope.schoolId,
      });
      const repo = createScopedRepositories(actor.scope);
      return repo.auditLogs.list();
    },
  });
}

export const listAuditLogsAuthorized = listAuditLogs;

export async function approveUser(
  actor: Actor,
  userId: string,
  options?: {
    role?: Role | undefined;
    assignedClassIds?: readonly number[] | "all" | undefined;
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<LocalUser> {
  return runLoggedServiceCall({
    actor,
    operation: "approveUser",
    opId: options?.opId,
    meta: { entity: "user", entityId: userId },
    fn: async (logMeta) => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
        resourceId: userId,
      });

      const repo = createScopedRepositories(actor.scope);
      let savedUser!: LocalUser;

      await db.transaction(
        "rw",
        [db.users, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: options?.opId,
            actor,
            operation: "approveUser",
            payload: {
              userId,
              role: options?.role ?? null,
              assignedClassIds: options?.assignedClassIds ?? null,
              expectedVersion: options?.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const existing = await repo.users.get(userId);
              if (!existing) {
                throw new NotFoundError({
                  code: "USER_NOT_FOUND",
                  userMessage: {
                    bn: "ব্যবহারকারী পাওয়া যায়নি",
                    en: `User "${userId}" not found`,
                  },
                  context: { userId },
                });
              }

              const nextRole: Role = options?.role ?? existing.role;
              const nextClasses = sanitizeClassAssignments(
                nextRole,
                options?.assignedClassIds ?? existing.assignedClassIds,
              );
              const candidate: LocalUser = {
                ...existing,
                role: nextRole,
                approved: true,
                assignedClassIds: nextClasses,
                updatedAt: new Date().toISOString(),
              };
              unwrapResult(
                validateUserRecord(candidate),
                "userService.approve",
              );

              const { saved, before } = await repo.users.putWithOcc(
                candidate,
                options?.expectedVersion,
              );

              await appendAuditEntry({
                actor,
                action: "manage",
                resourceType: "users",
                resourceId: userId,
                before: before ?? existing,
                after: saved,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "user",
                entityId: saved.id,
                operation: "upsert",
                baseVersion: (before ?? existing).version,
                baseSnapshot: { ...(before ?? existing) },
                payload: { ...saved },
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedUser = result;
        },
      );

      return savedUser;
    },
  });
}

export const approveUserAuthorized = approveUser;

export async function rejectUser(
  actor: Actor,
  userId: string,
  opts?: { expectedVersion?: number | undefined; opId?: string | undefined },
): Promise<void> {
  return runLoggedServiceCall({
    actor,
    operation: "rejectUser",
    opId: opts?.opId,
    meta: { entity: "user", entityId: userId },
    fn: async (logMeta) => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
        resourceId: userId,
      });
      if (userId === actor.userId) {
        throw new ValidationError({
          code: "CANNOT_REJECT_SELF",
          userMessage: {
            bn: "নিজের অ্যাকাউন্ট বাতিল করা যাবে না",
            en: "Cannot reject your own account",
          },
          context: { userId },
        });
      }

      const repo = createScopedRepositories(actor.scope);
      await db.transaction(
        "rw",
        [db.users, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const { replayed, opId: resolvedOpId } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "rejectUser",
            payload: { userId, expectedVersion: opts?.expectedVersion ?? null },
            fn: async ({ opId }) => {
              const existing = await repo.users.get(userId);
              if (!existing) {
                throw new NotFoundError({
                  code: "USER_NOT_FOUND",
                  userMessage: {
                    bn: "ব্যবহারকারী পাওয়া যায়নি",
                    en: `User "${userId}" not found`,
                  },
                  context: { userId },
                });
              }
              const allUsers = await repo.users.list();
              if (
                existing.role === "admin" &&
                existing.approved !== false &&
                countApprovedAdmins(allUsers) <= 1
              ) {
                throw new ValidationError({
                  code: "LAST_ADMIN_PROTECTED",
                  userMessage: {
                    bn: "সর্বশেষ অ্যাডমিন অ্যাকাউন্ট মোছা যাবে না",
                    en: "Cannot delete the last approved admin account",
                  },
                  context: { userId },
                });
              }

              const deleted = await repo.users.deleteWithOcc(
                userId,
                opts?.expectedVersion,
              );
              await appendAuditEntry({
                actor,
                action: "manage",
                resourceType: "users",
                resourceId: userId,
                before: deleted,
                after: null,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "user",
                entityId: userId,
                operation: "delete",
                baseVersion: deleted?.version,
                baseSnapshot: deleted ? { ...deleted } : undefined,
                payload: {
                  deletedUserId: userId,
                  deletedAt: new Date().toISOString(),
                },
              });
              return { deletedUserId: userId };
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
        },
      );
    },
  });
}

export const rejectUserAuthorized = rejectUser;

export async function updateUserRoleAndScope(
  actor: Actor,
  userId: string,
  nextRole: Role,
  nextClassIds?: readonly number[] | "all",
  opts?: { expectedVersion?: number | undefined; opId?: string | undefined },
): Promise<LocalUser> {
  return runLoggedServiceCall({
    actor,
    operation: "updateUserRoleAndScope",
    opId: opts?.opId,
    meta: { entity: "user", entityId: userId, nextRole },
    fn: async (logMeta) => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
        resourceId: userId,
      });

      const repo = createScopedRepositories(actor.scope);
      let savedUser!: LocalUser;

      await db.transaction(
        "rw",
        [db.users, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "updateUserRoleAndScope",
            payload: {
              userId,
              nextRole,
              nextClassIds: nextClassIds ?? null,
              expectedVersion: opts?.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const allUsers = await repo.users.list();
              const existing = allUsers.find((u) => u.id === userId);
              if (!existing) {
                throw new NotFoundError({
                  code: "USER_NOT_FOUND",
                  userMessage: {
                    bn: "ব্যবহারকারী পাওয়া যায়নি",
                    en: `User "${userId}" not found`,
                  },
                  context: { userId },
                });
              }

              if (
                existing.role === "admin" &&
                existing.approved !== false &&
                nextRole !== "admin" &&
                countApprovedAdmins(allUsers) <= 1
              ) {
                throw new ValidationError({
                  code: "LAST_ADMIN_PROTECTED",
                  userMessage: {
                    bn: "সর্বশেষ অ্যাডমিনের ভূমিকা পরিবর্তন করা যাবে না",
                    en: "Cannot demote the last approved admin",
                  },
                  context: { userId, nextRole },
                });
              }

              const candidate: LocalUser = {
                ...existing,
                role: nextRole,
                assignedClassIds: sanitizeClassAssignments(
                  nextRole,
                  nextClassIds ?? existing.assignedClassIds,
                ),
                updatedAt: new Date().toISOString(),
              };
              unwrapResult(
                validateUserRecord(candidate),
                "userService.updateRoleAndScope",
              );

              const { saved, before } = await repo.users.putWithOcc(
                candidate,
                opts?.expectedVersion,
              );

              await appendAuditEntry({
                actor,
                action: "manage",
                resourceType: "users",
                resourceId: userId,
                before: before ?? existing,
                after: saved,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "user",
                entityId: saved.id,
                operation: "upsert",
                baseVersion: (before ?? existing).version,
                baseSnapshot: { ...(before ?? existing) },
                payload: { ...saved },
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedUser = result;
        },
      );

      return savedUser;
    },
  });
}

export const updateUserRoleAndScopeAuthorized = updateUserRoleAndScope;

export async function deleteUser(
  actor: Actor,
  userId: string,
  opts?: { expectedVersion?: number; opId?: string },
): Promise<void> {
  return rejectUser(actor, userId, opts);
}

export const deleteUserAuthorized = deleteUser;
