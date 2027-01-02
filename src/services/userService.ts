import { db, type AuditLogRow, type LocalUser } from "../db/schema";
import {
  assertCan,
  VALID_ACCESS_PRIVILEGES,
  type AccessPrivilege,
  type Actor,
  type Role,
} from "../auth/policy";
import { generateUuidV7 } from "../domain/ids";
import { hashPassword } from "../lib/localAuth";
import { unwrapResult, validateUserRecord } from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import {
  deleteSchoolCloudProfile,
  fetchSchoolCloudProfiles,
  invokeAdminUserSync,
  updateSchoolCloudProfile,
} from "../lib/supabaseAuth";
import { runLoggedServiceCall } from "./serviceLogger";

const ALL_PRIMARY_CLASS_IDS: readonly number[] = [1, 2, 3, 4, 5];

function sanitizeClassAssignments(
  role: Role,
  assignedClassIds?: readonly number[] | "all",
): number[] | "all" {
  if (role === "admin" || role === "head_teacher" || role === "viewer") {
    return "all";
  }
  if (assignedClassIds === "all") {
    return [...ALL_PRIMARY_CLASS_IDS];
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

const CLOUD_MANAGED_PASSWORD_PLACEHOLDER = "cloud-managed-auth";

function toCloudAssignedClassIds(
  assigned: LocalUser["assignedClassIds"],
): number[] {
  if (assigned === "all") return [...ALL_PRIMARY_CLASS_IDS];
  if (!Array.isArray(assigned)) return [];
  return assigned.filter(
    (cid): cid is number => Number.isInteger(cid) && cid >= 1 && cid <= 5,
  );
}

export interface SyncSchoolUsersResult {
  readonly ok: boolean;
  readonly syncedCount: number;
  readonly addedCount: number;
  readonly updatedCount: number;
  readonly reason?: string | undefined;
}

/**
 * Pulls live Supabase `public.profiles` rows for the actor's active school
 * and merges them into local Dexie `db.users` with strict `school_id` isolation.
 * Works for every school so School Admins immediately see teachers who signed up
 * on other devices or were approved in Central Admin.
 */
export async function syncSchoolUsersFromCloud(
  actor: Actor,
): Promise<SyncSchoolUsersResult> {
  return runLoggedServiceCall({
    actor,
    operation: "syncSchoolUsersFromCloud",
    meta: { entity: "user" },
    fn: async () => {
      const schoolId = actor.scope.schoolId;
      assertCan(actor, "read", {
        type: "users",
        schoolId,
      });
      if (!schoolId || schoolId === "__central__") {
        return {
          ok: false,
          syncedCount: 0,
          addedCount: 0,
          updatedCount: 0,
          reason: "invalid_school_scope",
        };
      }

      const remote = await fetchSchoolCloudProfiles(schoolId);
      if (!remote.ok) {
        return {
          ok: false,
          syncedCount: 0,
          addedCount: 0,
          updatedCount: 0,
          reason: remote.reason,
        };
      }

      let addedCount = 0;
      let updatedCount = 0;
      const now = new Date().toISOString();

      await db.transaction("rw", [db.users], async () => {
        const localUsers = await db.users
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        const byId = new Map<string, LocalUser>();
        const byEmail = new Map<string, LocalUser>();
        for (const u of localUsers) {
          byId.set(u.id, u);
          byEmail.set(u.email.trim().toLowerCase(), u);
        }

        const syncedCloudEmails = new Set<string>();
        for (const cloud of remote.profiles) {
          if (cloud.school_id !== schoolId) continue;
          const normalizedEmail = cloud.email.trim().toLowerCase();
          syncedCloudEmails.add(normalizedEmail);
          const existingById = byId.get(cloud.id);
          const existingByEmail = byEmail.get(normalizedEmail);
          const existing = existingById ?? existingByEmail;

          const assignedClassIds: number[] | "all" =
            cloud.role === "admin" ||
            cloud.role === "head_teacher" ||
            cloud.role === "viewer"
              ? "all"
              : cloud.assigned_class_ids.filter(
                  (cid) => Number.isInteger(cid) && cid >= 1 && cid <= 5,
                );

          const resolvedPrivileges =
            cloud.custom_privileges === null
              ? undefined
              : cloud.custom_privileges !== undefined
                ? cloud.custom_privileges
                : existing?.customPrivileges;

          const candidate: LocalUser = {
            id: cloud.id,
            email: normalizedEmail,
            fullName: cloud.full_name,
            passwordHash:
              existing?.passwordHash || CLOUD_MANAGED_PASSWORD_PLACEHOLDER,
            role: cloud.role,
            approved: cloud.approved,
            assignedClassIds,
            ...(resolvedPrivileges !== undefined
              ? { customPrivileges: resolvedPrivileges }
              : {}),
            schoolId,
            createdAt: existing?.createdAt ?? cloud.created_at ?? now,
            updatedAt: cloud.updated_at ?? now,
            ...(existing?.passwordChangedAt !== undefined
              ? { passwordChangedAt: existing.passwordChangedAt }
              : {}),
            cloudSynced: true,
            version: Math.max(existing?.version ?? 1, cloud.version ?? 1),
          };

          const validated = validateUserRecord(candidate);
          if (!validated.ok) continue;

          if (existingByEmail && existingByEmail.id !== cloud.id) {
            await db.users.delete(existingByEmail.id);
          }

          if (!existing) {
            await db.users.put(candidate);
            addedCount += 1;
          } else {
            const changed =
              existing.id !== candidate.id ||
              existing.fullName !== candidate.fullName ||
              existing.role !== candidate.role ||
              existing.approved !== candidate.approved ||
              existing.cloudSynced !== true ||
              JSON.stringify(existing.assignedClassIds ?? []) !==
                JSON.stringify(candidate.assignedClassIds ?? []) ||
              JSON.stringify(existing.customPrivileges ?? null) !==
                JSON.stringify(candidate.customPrivileges ?? null);
            if (changed) {
              await db.users.put(candidate);
              updatedCount += 1;
            }
          }
        }

        // Flag local-only users not yet present in Supabase public.profiles
        for (const u of localUsers) {
          const emailKey = u.email.trim().toLowerCase();
          if (!syncedCloudEmails.has(emailKey) && u.cloudSynced !== false) {
            await db.users.put({ ...u, cloudSynced: false });
          }
        }
      });

      return {
        ok: true,
        syncedCount: remote.profiles.length,
        addedCount,
        updatedCount,
      };
    },
  });
}

export const syncSchoolUsersFromCloudAuthorized = syncSchoolUsersFromCloud;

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
              const existingClasses = existing.assignedClassIds;
              const hasExistingClasses =
                existingClasses === "all" ||
                (Array.isArray(existingClasses) && existingClasses.length > 0);
              const resolvedClassInput =
                options?.assignedClassIds !== undefined
                  ? options.assignedClassIds
                  : nextRole === "teacher" && !hasExistingClasses
                    ? ALL_PRIMARY_CLASS_IDS
                    : existingClasses;
              const nextClasses = sanitizeClassAssignments(
                nextRole,
                resolvedClassInput,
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

      void updateSchoolCloudProfile(actor.scope.schoolId, savedUser.id, {
        role: savedUser.role,
        approved: true,
        assigned_class_ids: toCloudAssignedClassIds(savedUser.assignedClassIds),
      });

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

      void invokeAdminUserSync({ action: "delete", userId }).then((res) => {
        if (!res.ok) {
          return deleteSchoolCloudProfile(actor.scope.schoolId, userId);
        }
        return undefined;
      });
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

      void updateSchoolCloudProfile(actor.scope.schoolId, savedUser.id, {
        role: savedUser.role,
        assigned_class_ids: toCloudAssignedClassIds(savedUser.assignedClassIds),
      });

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

function sanitizePrivileges(
  privileges?: readonly AccessPrivilege[] | undefined,
): AccessPrivilege[] | undefined {
  if (!Array.isArray(privileges)) return undefined;
  const deduped: AccessPrivilege[] = [];
  for (const p of privileges) {
    if (VALID_ACCESS_PRIVILEGES.has(p) && !deduped.includes(p)) {
      deduped.push(p);
    }
  }
  return deduped;
}

function redactUserForAudit(user: LocalUser): Record<string, unknown> {
  const { passwordHash: _redacted, ...rest } = user;
  void _redacted;
  return { ...rest, passwordHash: "[REDACTED]" };
}

export interface AdminCreateUserInput {
  readonly email: string;
  readonly fullName: string;
  readonly password: string;
  readonly role: Role;
  readonly assignedClassIds?: readonly number[] | "all" | undefined;
  readonly customPrivileges?: readonly AccessPrivilege[] | undefined;
  readonly approved?: boolean | undefined;
}

export interface AdminUpdateUserInput {
  readonly email?: string | undefined;
  readonly fullName?: string | undefined;
  readonly password?: string | undefined;
  readonly role?: Role | undefined;
  readonly assignedClassIds?: readonly number[] | "all" | undefined;
  readonly customPrivileges?: readonly AccessPrivilege[] | undefined;
  readonly approved?: boolean | undefined;
}

export async function createUserByAdmin(
  actor: Actor,
  input: AdminCreateUserInput,
  opts?: { opId?: string | undefined },
): Promise<LocalUser> {
  return runLoggedServiceCall({
    actor,
    operation: "createUserByAdmin",
    opId: opts?.opId,
    meta: { entity: "user", role: input.role },
    fn: async (logMeta) => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
      });

      const normalizedEmail = input.email.trim().toLowerCase();
      const trimmedName = input.fullName.trim();
      const rawPassword = input.password;

      if (
        !normalizedEmail ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
      ) {
        throw new ValidationError({
          code: "INVALID_EMAIL",
          userMessage: {
            bn: "সঠিক ইমেইল ঠিকানা লিখুন",
            en: "Please enter a valid email address",
          },
        });
      }
      if (!trimmedName) {
        throw new ValidationError({
          code: "INVALID_NAME",
          userMessage: {
            bn: "ব্যবহারকারীর নাম আবশ্যক",
            en: "Full name is required",
          },
        });
      }
      if (!rawPassword || rawPassword.length < 8) {
        throw new ValidationError({
          code: "WEAK_PASSWORD",
          userMessage: {
            bn: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে",
            en: "Password must be at least 8 characters long",
          },
        });
      }

      const passwordHash = await hashPassword(rawPassword);
      const repo = createScopedRepositories(actor.scope);
      let createdUser!: LocalUser;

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
            operation: "createUserByAdmin",
            payload: {
              email: normalizedEmail,
              fullName: trimmedName,
              role: input.role,
              assignedClassIds: input.assignedClassIds ?? null,
              customPrivileges: input.customPrivileges ?? null,
              approved: input.approved ?? true,
            },
            fn: async ({ opId }) => {
              const existingAll = await repo.users.list();
              if (
                existingAll.some(
                  (u) => u.email.trim().toLowerCase() === normalizedEmail,
                )
              ) {
                throw new ValidationError({
                  code: "DUPLICATE_EMAIL",
                  userMessage: {
                    bn: "এই ইমেইল দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট রয়েছে",
                    en: "An account with this email already exists",
                  },
                  context: { email: normalizedEmail },
                });
              }

              const now = new Date().toISOString();
              const nextClasses =
                input.assignedClassIds === "all"
                  ? "all"
                  : Array.isArray(input.assignedClassIds)
                    ? [...input.assignedClassIds]
                    : sanitizeClassAssignments(input.role, undefined);
              const nextPrivileges = sanitizePrivileges(input.customPrivileges);

              const candidate: LocalUser = {
                id: generateUuidV7(),
                email: normalizedEmail,
                fullName: trimmedName,
                passwordHash,
                role: input.role,
                approved: input.approved ?? true,
                assignedClassIds: nextClasses,
                ...(nextPrivileges !== undefined
                  ? { customPrivileges: nextPrivileges }
                  : {}),
                schoolId: actor.scope.schoolId,
                createdAt: now,
                updatedAt: now,
                passwordChangedAt: now,
              };

              unwrapResult(
                validateUserRecord(candidate),
                "userService.createUserByAdmin",
              );

              const { saved } = await repo.users.putWithOcc(candidate);

              await appendAuditEntry({
                actor,
                action: "manage",
                resourceType: "users",
                resourceId: saved.id,
                before: null,
                after: redactUserForAudit(saved),
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "user",
                entityId: saved.id,
                operation: "upsert",
                payload: redactUserForAudit(saved),
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          createdUser = result;
        },
      );

      // Best-effort real-time cloud provisioning so the teacher immediately appears
      // in Central Admin & can sign in on their own phone without a separate invite.
      const cloudRes = await invokeAdminUserSync({
        action: "create",
        schoolId: actor.scope.schoolId,
        email: createdUser.email,
        fullName: createdUser.fullName,
        password: rawPassword,
        role: createdUser.role,
        approved: createdUser.approved !== false,
        assignedClassIds: toCloudAssignedClassIds(createdUser.assignedClassIds),
        customPrivileges: createdUser.customPrivileges ?? null,
      });

      if (cloudRes.ok && cloudRes.profile) {
        const reconciled: LocalUser = {
          ...createdUser,
          id: cloudRes.profile.id,
          cloudSynced: true,
          updatedAt: cloudRes.profile.updated_at ?? createdUser.updatedAt,
          version: Math.max(
            createdUser.version ?? 1,
            cloudRes.profile.version ?? 1,
          ),
        };
        await db.transaction("rw", [db.users], async () => {
          if (createdUser.id !== reconciled.id) {
            await db.users.delete(createdUser.id);
          }
          await db.users.put(reconciled);
        });
        createdUser = reconciled;
      } else {
        const localOnly: LocalUser = { ...createdUser, cloudSynced: false };
        await db.users.put(localOnly);
        createdUser = localOnly;
      }

      return createdUser;
    },
  });
}

export const createUserByAdminAuthorized = createUserByAdmin;

export interface ProvisionLocalUserResult {
  readonly ok: boolean;
  readonly user?: LocalUser | undefined;
  readonly reason?: string | undefined;
  readonly error?: string | undefined;
}

/**
 * Provisions an existing local-only user (created offline or before Edge Function
 * deployment) into Supabase `auth.users` + `public.profiles` strictly within the
 * School Admin's `school_id`, reconciling the local Dexie ID to the cloud UUID.
 */
export async function provisionLocalUserToCloud(
  actor: Actor,
  userId: string,
  password: string,
): Promise<ProvisionLocalUserResult> {
  return runLoggedServiceCall({
    actor,
    operation: "provisionLocalUserToCloud",
    meta: { entity: "user", entityId: userId },
    fn: async () => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
        resourceId: userId,
      });
      if (!password || password.length < 8) {
        throw new ValidationError({
          code: "WEAK_PASSWORD",
          userMessage: {
            bn: "ক্লাউডে পাঠাতে কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দিন",
            en: "Password must be at least 8 characters long",
          },
        });
      }

      const repo = createScopedRepositories(actor.scope);
      const existing = (await repo.users.list()).find((u) => u.id === userId);
      if (!existing) {
        throw new NotFoundError({
          code: "USER_NOT_FOUND",
          userMessage: {
            bn: "ব্যবহারকারী পাওয়া যায়নি",
            en: `User "${userId}" not found`,
          },
          context: { userId },
        });
      }

      const cloudRes = await invokeAdminUserSync({
        action: "create",
        schoolId: actor.scope.schoolId,
        email: existing.email,
        fullName: existing.fullName,
        password,
        role: existing.role,
        approved: existing.approved !== false,
        assignedClassIds: toCloudAssignedClassIds(existing.assignedClassIds),
        customPrivileges: existing.customPrivileges ?? null,
      });

      if (!cloudRes.ok || !cloudRes.profile) {
        return {
          ok: false,
          reason: cloudRes.reason,
          error:
            cloudRes.reason === "function_not_deployed"
              ? "Supabase Edge Function (admin-user-sync) এখনো ডিপ্লয় করা হয়নি।"
              : cloudRes.error ||
                "ক্লাউডে সিঙ্ক করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।",
        };
      }

      const nextPasswordHash = await hashPassword(password);
      const now = new Date().toISOString();
      const reconciled: LocalUser = {
        ...existing,
        id: cloudRes.profile.id,
        passwordHash: nextPasswordHash,
        cloudSynced: true,
        updatedAt: cloudRes.profile.updated_at ?? now,
        passwordChangedAt: now,
        version: Math.max(existing.version ?? 1, cloudRes.profile.version ?? 1),
      };

      await db.transaction("rw", [db.users], async () => {
        if (existing.id !== reconciled.id) {
          await db.users.delete(existing.id);
        }
        await db.users.put(reconciled);
      });

      return { ok: true, user: reconciled };
    },
  });
}

export const provisionLocalUserToCloudAuthorized = provisionLocalUserToCloud;

export async function updateUserByAdmin(
  actor: Actor,
  userId: string,
  patch: AdminUpdateUserInput,
  opts?: { expectedVersion?: number | undefined; opId?: string | undefined },
): Promise<LocalUser> {
  return runLoggedServiceCall({
    actor,
    operation: "updateUserByAdmin",
    opId: opts?.opId,
    meta: { entity: "user", entityId: userId },
    fn: async (logMeta) => {
      assertCan(actor, "manage", {
        type: "users",
        schoolId: actor.scope.schoolId,
        resourceId: userId,
      });

      let nextPasswordHash: string | undefined;
      if (patch.password !== undefined && patch.password !== "") {
        if (patch.password.length < 8) {
          throw new ValidationError({
            code: "WEAK_PASSWORD",
            userMessage: {
              bn: "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে",
              en: "New password must be at least 8 characters long",
            },
          });
        }
        nextPasswordHash = await hashPassword(patch.password);
      }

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
            operation: "updateUserByAdmin",
            payload: {
              userId,
              email: patch.email ?? null,
              fullName: patch.fullName ?? null,
              passwordChanged: Boolean(nextPasswordHash),
              role: patch.role ?? null,
              assignedClassIds: patch.assignedClassIds ?? null,
              customPrivileges: patch.customPrivileges ?? null,
              approved: patch.approved ?? null,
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

              const nextEmail =
                patch.email !== undefined
                  ? patch.email.trim().toLowerCase()
                  : existing.email;
              if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
                throw new ValidationError({
                  code: "INVALID_EMAIL",
                  userMessage: {
                    bn: "সঠিক ইমেইল ঠিকানা লিখুন",
                    en: "Please enter a valid email address",
                  },
                });
              }
              if (
                allUsers.some(
                  (u) =>
                    u.id !== userId &&
                    u.email.trim().toLowerCase() === nextEmail,
                )
              ) {
                throw new ValidationError({
                  code: "DUPLICATE_EMAIL",
                  userMessage: {
                    bn: "এই ইমেইল অন্য একজন ব্যবহারকারীর নামে নিবন্ধিত",
                    en: "Another account already uses this email",
                  },
                  context: { email: nextEmail },
                });
              }

              const nextName =
                patch.fullName !== undefined
                  ? patch.fullName.trim()
                  : existing.fullName;
              if (!nextName) {
                throw new ValidationError({
                  code: "INVALID_NAME",
                  userMessage: {
                    bn: "ব্যবহারকারীর নাম আবশ্যক",
                    en: "Full name is required",
                  },
                });
              }

              const nextRole: Role = patch.role ?? existing.role;
              const nextApproved =
                patch.approved !== undefined
                  ? patch.approved
                  : (existing.approved ?? true);

              if (
                existing.role === "admin" &&
                existing.approved !== false &&
                (nextRole !== "admin" || !nextApproved) &&
                countApprovedAdmins(allUsers) <= 1
              ) {
                throw new ValidationError({
                  code: "LAST_ADMIN_PROTECTED",
                  userMessage: {
                    bn: "সর্বশেষ সক্রিয় অ্যাডমিনের ভূমিকা পরিবর্তন বা নিষ্ক্রিয় করা যাবে না",
                    en: "Cannot demote or disable the last approved admin",
                  },
                  context: { userId, nextRole, nextApproved },
                });
              }

              const now = new Date().toISOString();
              const nextClasses =
                patch.assignedClassIds !== undefined
                  ? patch.assignedClassIds === "all"
                    ? "all"
                    : [...patch.assignedClassIds]
                  : existing.assignedClassIds;
              const nextPrivileges =
                patch.customPrivileges !== undefined
                  ? sanitizePrivileges(patch.customPrivileges)
                  : existing.customPrivileges;

              const candidate: LocalUser = {
                ...existing,
                email: nextEmail,
                fullName: nextName,
                passwordHash: nextPasswordHash ?? existing.passwordHash,
                role: nextRole,
                approved: nextApproved,
                assignedClassIds: nextClasses,
                ...(nextPrivileges !== undefined
                  ? { customPrivileges: nextPrivileges }
                  : {}),
                updatedAt: now,
                ...(nextPasswordHash ? { passwordChangedAt: now } : {}),
              };

              unwrapResult(
                validateUserRecord(candidate),
                "userService.updateUserByAdmin",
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
                before: redactUserForAudit(before ?? existing),
                after: redactUserForAudit(saved),
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "user",
                entityId: saved.id,
                operation: "upsert",
                baseVersion: (before ?? existing).version,
                baseSnapshot: redactUserForAudit(before ?? existing),
                payload: redactUserForAudit(saved),
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedUser = result;
        },
      );

      void invokeAdminUserSync({
        action: "update",
        userId: savedUser.id,
        schoolId: actor.scope.schoolId,
        email: savedUser.email,
        fullName: savedUser.fullName,
        ...(patch.password ? { password: patch.password } : {}),
        role: savedUser.role,
        approved: savedUser.approved !== false,
        assignedClassIds: toCloudAssignedClassIds(savedUser.assignedClassIds),
        customPrivileges: savedUser.customPrivileges ?? null,
      }).then((res) => {
        if (!res.ok) {
          return updateSchoolCloudProfile(actor.scope.schoolId, savedUser.id, {
            full_name: savedUser.fullName,
            role: savedUser.role,
            approved: savedUser.approved !== false,
            assigned_class_ids: toCloudAssignedClassIds(
              savedUser.assignedClassIds,
            ),
            custom_privileges: savedUser.customPrivileges ?? null,
          });
        }
        return undefined;
      });

      return savedUser;
    },
  });
}

export const updateUserByAdminAuthorized = updateUserByAdmin;
