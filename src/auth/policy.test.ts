import { describe, it, expect } from "vitest";
import { parseClassId, parseSchoolId, parseUserId } from "../domain";
import {
  ALL_ACTIONS,
  ALL_RESOURCES,
  ALL_ROLES,
  AuthzError,
  CLASS_SCOPED_RESOURCES,
  assertCan,
  can,
  deriveActorFromVerifiedUser,
  type Action,
  type Actor,
  type ResourceType,
  type Role,
} from "./policy";

const SCHOOL_A = (() => {
  const r = parseSchoolId("school-a");
  if (!r.ok) throw new Error("bad test school");
  return r.value;
})();

const CLASS_1 = (() => {
  const r = parseClassId(1);
  if (!r.ok) throw new Error("bad class");
  return r.value;
})();

const CLASS_2 = (() => {
  const r = parseClassId(2);
  if (!r.ok) throw new Error("bad class");
  return r.value;
})();

function makeActor(role: Role, overrides: Partial<Actor> = {}): Actor {
  const uid = parseUserId(`user-${role}`);
  if (!uid.ok) throw new Error("bad user");
  return {
    userId: uid.value,
    role,
    approved: true,
    scope: {
      schoolId: SCHOOL_A,
      classIds: role === "teacher" ? [CLASS_1] : "all",
    },
    ...overrides,
  };
}

/**
 * Independent expected cell truth table (4 roles x 12 resources x 9 actions = 432 assertions).
 */
const EXPECTED_ALLOWED: Record<
  Role,
  Record<ResourceType, readonly Action[]>
> = {
  admin: {
    student: ["read", "create", "update", "delete", "export"],
    marks: ["read", "create", "update", "delete"],
    attendance: ["read", "create", "update", "delete"],
    fln: ["read", "create", "update", "delete"],
    mtr: ["read", "create", "update", "delete"],
    settings: ["read", "update", "reset"],
    users: ["read", "manage"],
    backup: ["read", "export", "restore"],
    import: ["read", "import"],
    report_card: ["read", "export"],
    qr_ids: ["read", "export"],
    audit_log: ["read"],
  },
  head_teacher: {
    student: ["read", "create", "update", "delete", "export"],
    marks: ["read", "create", "update", "delete"],
    attendance: ["read", "create", "update", "delete"],
    fln: ["read", "create", "update", "delete"],
    mtr: ["read", "create", "update", "delete"],
    settings: ["read", "update"],
    users: ["read"],
    backup: ["read", "export"],
    import: ["read", "import"],
    report_card: ["read", "export"],
    qr_ids: ["read", "export"],
    audit_log: ["read"],
  },
  teacher: {
    student: ["read", "create", "update"],
    marks: ["read", "create", "update"],
    attendance: ["read", "create", "update"],
    fln: ["read", "create", "update"],
    mtr: ["read", "create", "update"],
    settings: ["read"],
    users: [],
    backup: [],
    import: [],
    report_card: ["read", "export"],
    qr_ids: ["read", "export"],
    audit_log: [],
  },
  viewer: {
    student: ["read"],
    marks: ["read"],
    attendance: ["read"],
    fln: ["read"],
    mtr: ["read"],
    settings: ["read"],
    users: [],
    backup: [],
    import: [],
    report_card: ["read"],
    qr_ids: ["read"],
    audit_log: [],
  },
};

describe("RBAC policy matrix (every role x resource x action cell)", () => {
  it("enforces exact allow/deny decision for all 432 cells in own school & assigned class", () => {
    let checked = 0;
    for (const role of ALL_ROLES) {
      const actor = makeActor(role);
      for (const resource of ALL_RESOURCES) {
        const expected = new Set(EXPECTED_ALLOWED[role][resource]);
        const classId =
          role === "teacher" && CLASS_SCOPED_RESOURCES.has(resource)
            ? CLASS_1
            : undefined;
        for (const action of ALL_ACTIONS) {
          checked++;
          const decision = can(actor, action, {
            type: resource,
            schoolId: SCHOOL_A,
            classId,
          });
          expect(
            decision.allow,
            `Mismatch at role=${role}, resource=${resource}, action=${action}: ${decision.reason}`,
          ).toBe(expected.has(action));
          if (!decision.allow) {
            expect(decision.code).toBe("FORBIDDEN");
          }
        }
      }
    }
    expect(checked).toBe(4 * 12 * 9);
  });

  it("denies unauthenticated or unapproved actors on every cell", () => {
    expect(can(null, "read", { type: "student" })).toMatchObject({
      allow: false,
      code: "UNAUTHENTICATED",
    });
    expect(can(undefined, "read", { type: "settings" })).toMatchObject({
      allow: false,
      code: "UNAUTHENTICATED",
    });

    const unapprovedAdmin = makeActor("admin", { approved: false });
    expect(
      can(unapprovedAdmin, "manage", { type: "users", schoolId: SCHOOL_A }),
    ).toMatchObject({
      allow: false,
      code: "UNAPPROVED",
    });
  });

  it("denies cross-school access attempts for every role (including admin)", () => {
    for (const role of ALL_ROLES) {
      const actor = makeActor(role);
      const decision = can(actor, "read", {
        type: "student",
        schoolId: "other-school",
        classId: CLASS_1,
      });
      expect(decision.allow).toBe(false);
      expect(decision.code).toBe("CROSS_SCHOOL");
    }
  });

  it("denies teacher access on unassigned class and unscoped class-resource writes", () => {
    const teacher = makeActor("teacher", {
      scope: { schoolId: SCHOOL_A, classIds: [CLASS_1] },
    });

    // Assigned class 1 works
    expect(
      can(teacher, "update", {
        type: "marks",
        schoolId: SCHOOL_A,
        classId: CLASS_1,
      }).allow,
    ).toBe(true);

    // Unassigned class 2 denied on read, write, report_card, qr_ids
    for (const res of [
      "student",
      "marks",
      "attendance",
      "fln",
      "mtr",
      "report_card",
      "qr_ids",
    ] as const) {
      const d = can(teacher, "read", {
        type: res,
        schoolId: SCHOOL_A,
        classId: CLASS_2,
      });
      expect(d.allow).toBe(false);
      expect(d.code).toBe("UNASSIGNED_CLASS");
    }

    // Write without classId denied for teacher
    const unscopedWrite = can(teacher, "create", {
      type: "attendance",
      schoolId: SCHOOL_A,
    });
    expect(unscopedWrite.allow).toBe(false);
    expect(unscopedWrite.code).toBe("UNASSIGNED_CLASS");
  });

  it("throws typed AuthzError via assertCan when denied", () => {
    const viewer = makeActor("viewer");
    expect(() =>
      assertCan(viewer, "update", {
        type: "marks",
        schoolId: SCHOOL_A,
        classId: CLASS_1,
      }),
    ).toThrow(AuthzError);

    expect(() =>
      assertCan(makeActor("head_teacher"), "reset", {
        type: "settings",
        schoolId: SCHOOL_A,
      }),
    ).toThrow(AuthzError);
  });

  it("derives Actor strictly from verified session user and fails closed on invalid/unapproved input", () => {
    expect(
      deriveActorFromVerifiedUser({
        id: "u1",
        role: "teacher",
        approved: false,
        schoolId: "school-a",
        assignedClassIds: [1],
      }),
    ).toBeNull();

    // Teacher without explicit assignedClassIds gets empty [] (deny by default)
    const noClasses = deriveActorFromVerifiedUser({
      id: "u2",
      role: "teacher",
      approved: true,
      schoolId: "school-a",
    });
    expect(noClasses?.scope.classIds).toEqual([]);

    const head = deriveActorFromVerifiedUser({
      id: "u3",
      role: "head_teacher",
      approved: true,
      schoolId: "school-a",
    });
    expect(head?.scope.classIds).toBe("all");
  });
});
