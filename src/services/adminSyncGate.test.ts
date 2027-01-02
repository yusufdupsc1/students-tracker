import { describe, expect, it, vi } from "vitest";
import type { Actor } from "../auth/policy";
import type { ClassId } from "../domain";
import { deriveActorFromVerifiedUser } from "../auth/policy";
import {
  canActorPushSync,
  createSyncCoordinator,
  isAdminSyncController,
} from "./syncService";

function makeActor(
  role: Actor["role"],
  userId: string,
  classIds: Actor["scope"]["classIds"] = "all",
): Actor {
  return {
    userId: userId as Actor["userId"],
    role,
    approved: true,
    scope: {
      schoolId: "school-1" as Actor["scope"]["schoolId"],
      classIds,
    },
  };
}

describe("Scoped Role-Based Sync Push Gate", () => {
  it("allows real-time auto-sync for admin, head_teacher, and scoped teacher; denies viewer, unassigned teacher, and null", () => {
    expect(canActorPushSync(makeActor("admin", "u-admin"))).toBe(true);
    expect(canActorPushSync(makeActor("head_teacher", "u-ht"))).toBe(true);
    expect(canActorPushSync(makeActor("teacher", "u-t-all", "all"))).toBe(true);
    expect(
      canActorPushSync(makeActor("teacher", "u-t-1", [1 as ClassId])),
    ).toBe(true);
    expect(canActorPushSync(makeActor("teacher", "u-t-empty", []))).toBe(false);
    expect(canActorPushSync(makeActor("viewer", "u-v"))).toBe(false);
    expect(canActorPushSync(null)).toBe(false);
    expect(canActorPushSync(undefined)).toBe(false);
  });

  it("honors assignedClassIds='all' for teachers while preserving deny-by-default for undefined", () => {
    const allClassTeacher = deriveActorFromVerifiedUser({
      id: "u-teacher-all",
      role: "teacher",
      approved: true,
      schoolId: "school-1",
      assignedClassIds: "all",
    });
    expect(allClassTeacher?.scope.classIds).toBe("all");
    expect(canActorPushSync(allClassTeacher)).toBe(true);

    const unassignedTeacher = deriveActorFromVerifiedUser({
      id: "u-teacher-none",
      role: "teacher",
      approved: true,
      schoolId: "school-1",
    });
    expect(unassignedTeacher?.scope.classIds).toEqual([]);
    expect(canActorPushSync(unassignedTeacher)).toBe(false);
  });

  it("blocks drainOnce for viewer and unassigned teacher with admin_only_locked and zero transport calls", async () => {
    const push = vi.fn();
    const coord = createSyncCoordinator({
      transport: { push, fetchEntity: vi.fn() },
      isOnline: () => true,
    });

    const viewerRes = await coord.drainOnce(makeActor("viewer", "u-v"));
    expect(viewerRes.status).toBe("admin_only_locked");
    expect(viewerRes.attempted).toBe(0);
    expect(viewerRes.synced).toBe(0);

    const unassignedRes = await coord.drainOnce(
      makeActor("teacher", "u-t-empty", []),
    );
    expect(unassignedRes.status).toBe("admin_only_locked");
    expect(unassignedRes.attempted).toBe(0);
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps bulk backfill, selective force-sync, and discard strictly admin-only", async () => {
    const coord = createSyncCoordinator({
      transport: { push: vi.fn(), fetchEntity: vi.fn() },
      isOnline: () => true,
    });
    const ht = makeActor("head_teacher", "u-ht");
    const teacher = makeActor("teacher", "u-t", "all");

    expect(isAdminSyncController(makeActor("admin", "u-admin"))).toBe(true);
    expect(isAdminSyncController(ht)).toBe(false);
    expect(isAdminSyncController(teacher)).toBe(false);

    await expect(coord.syncSelectedItems(ht, ["op-1"])).rejects.toThrow(
      /শুধুমাত্র অ্যাডমিন/,
    );
    await expect(coord.discardOutboxItems(teacher, ["op-1"])).rejects.toThrow(
      /শুধুমাত্র অ্যাডমিন/,
    );
    await expect(coord.backfillLocalToCloud(ht)).rejects.toThrow(
      /শুধুমাত্র অ্যাডমিন/,
    );
  });
});
