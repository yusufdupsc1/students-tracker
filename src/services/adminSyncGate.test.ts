import { describe, expect, it, vi } from "vitest";
import type { Actor } from "../auth/policy";
import { canActorPushSync, createSyncCoordinator } from "./syncService";

function makeActor(role: Actor["role"], userId: string): Actor {
  return {
    userId: userId as Actor["userId"],
    role,
    approved: true,
    scope: {
      schoolId: "school-1" as Actor["scope"]["schoolId"],
      classIds: "all",
    },
  };
}

describe("Admin-Only Sync Push Gate", () => {
  it("allows sync push strictly for admin role and denies all other roles", () => {
    expect(canActorPushSync(makeActor("admin", "u-admin"))).toBe(true);
    expect(canActorPushSync(makeActor("head_teacher", "u-ht"))).toBe(false);
    expect(canActorPushSync(makeActor("teacher", "u-t"))).toBe(false);
    expect(canActorPushSync(makeActor("viewer", "u-v"))).toBe(false);
    expect(canActorPushSync(null)).toBe(false);
    expect(canActorPushSync(undefined)).toBe(false);
  });

  it("blocks drainOnce for head_teacher and teacher with admin_only_locked and zero transport calls", async () => {
    const push = vi.fn();
    const coord = createSyncCoordinator({
      transport: { push, fetchEntity: vi.fn() },
      isOnline: () => true,
    });

    const htRes = await coord.drainOnce(makeActor("head_teacher", "u-ht"));
    expect(htRes.status).toBe("admin_only_locked");
    expect(htRes.attempted).toBe(0);
    expect(htRes.synced).toBe(0);

    const tRes = await coord.drainOnce(makeActor("teacher", "u-t"));
    expect(tRes.status).toBe("admin_only_locked");
    expect(tRes.attempted).toBe(0);
    expect(push).not.toHaveBeenCalled();
  });

  it("rejects syncSelectedItems, discardOutboxItems, and backfillLocalToCloud for non-admins", async () => {
    const coord = createSyncCoordinator({
      transport: { push: vi.fn(), fetchEntity: vi.fn() },
      isOnline: () => true,
    });
    const ht = makeActor("head_teacher", "u-ht");
    const teacher = makeActor("teacher", "u-t");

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
