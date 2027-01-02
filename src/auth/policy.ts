/**
 * Single RBAC & Tenant Scope Policy Module (`src/auth/policy.ts`).
 *
 * Pure, table-driven, deny-by-default.
 * Zero React, zero Dexie, zero browser storage or network I/O.
 */

import {
  parseClassId,
  parseSchoolId,
  parseUserId,
  type ClassId,
  type SchoolId,
  type UserId,
} from "../domain";
import { AuthzError as TaxonomyAuthzError } from "../lib/errors";

export type Role = "admin" | "head_teacher" | "teacher" | "viewer";

export const ALL_ROLES: readonly Role[] = [
  "admin",
  "head_teacher",
  "teacher",
  "viewer",
];

export type AccessPrivilege =
  | "students_manage"
  | "marks_edit"
  | "attendance_edit"
  | "fln_edit"
  | "mtr_edit"
  | "reports_print"
  | "import_export"
  | "settings_edit"
  | "users_manage"
  | "audit_view";

export interface AccessPrivilegeMeta {
  readonly key: AccessPrivilege;
  readonly labelBn: string;
  readonly descBn: string;
}

export const ALL_ACCESS_PRIVILEGES: readonly AccessPrivilegeMeta[] = [
  {
    key: "students_manage",
    labelBn: "শিক্ষার্থী ব্যবস্থাপনা",
    descBn: "শিক্ষার্থী যোগ, সম্পাদনা, মুছুন ও এক্সপোর্ট",
  },
  {
    key: "marks_edit",
    labelBn: "নম্বর এন্ট্রি ও সম্পাদনা",
    descBn: "প্রান্তিক ও বার্ষিক নম্বর সংরক্ষণ ও সংশোধন",
  },
  {
    key: "attendance_edit",
    labelBn: "দৈনিক হাজিরা ও রেজিস্টার",
    descBn: "হাজিরা গ্রহণ, সংশোধন ও মাসিক রেজিস্টার",
  },
  {
    key: "fln_edit",
    labelBn: "FLN রুব্রিক মূল্যায়ন",
    descBn: "FLN দক্ষতা স্কোর এন্ট্রি ও হালনাগাদ",
  },
  {
    key: "mtr_edit",
    labelBn: "MTR দক্ষতা ট্র্যাকিং",
    descBn: "পঠন ও গণিত চার নিয়ম দক্ষতা মূল্যায়ন",
  },
  {
    key: "reports_print",
    labelBn: "সনদ, প্রবেশপত্র ও রিপোর্ট প্রিন্ট",
    descBn: "ফলাফল কার্ড, ট্যাবুলেশন, QR আইডি ও সনদ",
  },
  {
    key: "import_export",
    labelBn: "Excel ইমপোর্ট ও ব্যাকআপ",
    descBn: "বাল্ক ইমপোর্ট, ব্যাকআপ ডাউনলোড ও রিস্টোর",
  },
  {
    key: "settings_edit",
    labelBn: "বিদ্যালয় সেটিংস ও গ্রেডিং",
    descBn: "বিদ্যালয়ের তথ্য, সিল/স্বাক্ষর ও গ্রেডিং স্কেল",
  },
  {
    key: "users_manage",
    labelBn: "ব্যবহারকারী ও অ্যাডমিন পরিচালনা",
    descBn: "নতুন ব্যবহারকারী/অ্যাডমিন তৈরি, সম্পাদনা ও অপসারণ",
  },
  {
    key: "audit_view",
    labelBn: "নিরাপত্তা অডিট লগ",
    descBn: "সিস্টেম পরিবর্তন ও নিরাপত্তা লগ পর্যবেক্ষণ",
  },
];

export const VALID_ACCESS_PRIVILEGES: ReadonlySet<AccessPrivilege> = new Set(
  ALL_ACCESS_PRIVILEGES.map((p) => p.key),
);

export const DEFAULT_ROLE_PRIVILEGES: Readonly<
  Record<Role, readonly AccessPrivilege[]>
> = {
  admin: ALL_ACCESS_PRIVILEGES.map((p) => p.key),
  head_teacher: [
    "students_manage",
    "marks_edit",
    "attendance_edit",
    "fln_edit",
    "mtr_edit",
    "reports_print",
    "import_export",
    "settings_edit",
    "audit_view",
  ],
  teacher: [
    "students_manage",
    "marks_edit",
    "attendance_edit",
    "fln_edit",
    "mtr_edit",
    "reports_print",
  ],
  viewer: ["reports_print"],
};

const PRIVILEGE_GRANTS: Readonly<
  Record<AccessPrivilege, readonly (readonly [ResourceType, Action])[]>
> = {
  students_manage: [
    ["student", "read"],
    ["student", "create"],
    ["student", "update"],
    ["student", "delete"],
    ["student", "export"],
  ],
  marks_edit: [
    ["marks", "read"],
    ["marks", "create"],
    ["marks", "update"],
    ["marks", "delete"],
  ],
  attendance_edit: [
    ["attendance", "read"],
    ["attendance", "create"],
    ["attendance", "update"],
    ["attendance", "delete"],
  ],
  fln_edit: [
    ["fln", "read"],
    ["fln", "create"],
    ["fln", "update"],
    ["fln", "delete"],
  ],
  mtr_edit: [
    ["mtr", "read"],
    ["mtr", "create"],
    ["mtr", "update"],
    ["mtr", "delete"],
  ],
  reports_print: [
    ["report_card", "read"],
    ["report_card", "export"],
    ["qr_ids", "read"],
    ["qr_ids", "export"],
  ],
  import_export: [
    ["import", "read"],
    ["import", "import"],
    ["backup", "read"],
    ["backup", "export"],
    ["backup", "restore"],
  ],
  settings_edit: [
    ["settings", "read"],
    ["settings", "update"],
    ["settings", "reset"],
  ],
  users_manage: [
    ["users", "read"],
    ["users", "manage"],
  ],
  audit_view: [["audit_log", "read"]],
};

const CORE_READ_RESOURCES: ReadonlySet<ResourceType> = new Set([
  "student",
  "marks",
  "attendance",
  "fln",
  "mtr",
  "settings",
  "report_card",
  "qr_ids",
]);

export function getEffectivePrivileges(
  role: Role,
  customPrivileges?: readonly AccessPrivilege[] | undefined,
): AccessPrivilege[] {
  if (Array.isArray(customPrivileges)) {
    return customPrivileges.filter((p): p is AccessPrivilege =>
      VALID_ACCESS_PRIVILEGES.has(p),
    );
  }
  return [...(DEFAULT_ROLE_PRIVILEGES[role] ?? [])];
}

export type ResourceType =
  | "student"
  | "marks"
  | "attendance"
  | "fln"
  | "mtr"
  | "settings"
  | "users"
  | "backup"
  | "import"
  | "report_card"
  | "qr_ids"
  | "audit_log";

export const ALL_RESOURCES: readonly ResourceType[] = [
  "student",
  "marks",
  "attendance",
  "fln",
  "mtr",
  "settings",
  "users",
  "backup",
  "import",
  "report_card",
  "qr_ids",
  "audit_log",
];

export type Action =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "export"
  | "import"
  | "restore"
  | "manage"
  | "reset";

export const ALL_ACTIONS: readonly Action[] = [
  "read",
  "create",
  "update",
  "delete",
  "export",
  "import",
  "restore",
  "manage",
  "reset",
];

export interface Scope {
  readonly schoolId: SchoolId;
  readonly classIds: readonly ClassId[] | "all";
}

export interface Actor {
  readonly userId: UserId;
  readonly role: Role;
  readonly approved: boolean;
  readonly scope: Scope;
  readonly customPrivileges?: readonly AccessPrivilege[] | undefined;
}

export interface ResourceRef {
  readonly type: ResourceType;
  readonly schoolId?: SchoolId | string | undefined;
  readonly classId?: ClassId | number | undefined;
  readonly resourceId?: string | undefined;
}

export type AuthzErrorCode =
  | "UNAUTHENTICATED"
  | "UNAPPROVED"
  | "FORBIDDEN"
  | "CROSS_SCHOOL"
  | "UNASSIGNED_CLASS"
  | "PRIVILEGE_ESCALATION";

export interface Decision {
  readonly allow: boolean;
  readonly reason: string;
  readonly code?: AuthzErrorCode;
}

export class AuthzError extends TaxonomyAuthzError {
  declare readonly code: AuthzErrorCode;
  readonly decision: Decision;

  constructor(decision: Decision, code?: AuthzErrorCode) {
    const resolvedCode = code ?? decision.code ?? "FORBIDDEN";
    super({
      code: resolvedCode,
      userMessage: {
        bn: decision.reason,
        en: `Access denied (${resolvedCode})`,
      },
      context: { code: resolvedCode },
    });
    this.name = "AuthzError";
    this.code = resolvedCode;
    this.decision = decision;
  }
}

export const CLASS_SCOPED_RESOURCES: ReadonlySet<ResourceType> = new Set([
  "student",
  "marks",
  "attendance",
  "fln",
  "mtr",
  "report_card",
  "qr_ids",
]);

const WRITE_ACTIONS: ReadonlySet<Action> = new Set([
  "create",
  "update",
  "delete",
]);

/**
 * Canonical permission matrix (`role -> resource -> allowed actions`).
 * Any combination omitted here evaluates to DENY.
 */
export const PERMISSION_MATRIX: Readonly<
  Record<Role, Readonly<Record<ResourceType, ReadonlySet<Action>>>>
> = {
  admin: {
    student: new Set(["read", "create", "update", "delete", "export"]),
    marks: new Set(["read", "create", "update", "delete"]),
    attendance: new Set(["read", "create", "update", "delete"]),
    fln: new Set(["read", "create", "update", "delete"]),
    mtr: new Set(["read", "create", "update", "delete"]),
    settings: new Set(["read", "update", "reset"]),
    users: new Set(["read", "manage"]),
    backup: new Set(["read", "export", "restore"]),
    import: new Set(["read", "import"]),
    report_card: new Set(["read", "export"]),
    qr_ids: new Set(["read", "export"]),
    audit_log: new Set(["read"]),
  },
  head_teacher: {
    student: new Set(["read", "create", "update", "delete", "export"]),
    marks: new Set(["read", "create", "update", "delete"]),
    attendance: new Set(["read", "create", "update", "delete"]),
    fln: new Set(["read", "create", "update", "delete"]),
    mtr: new Set(["read", "create", "update", "delete"]),
    settings: new Set(["read", "update"]),
    users: new Set(["read"]),
    backup: new Set(["read", "export"]),
    import: new Set(["read", "import"]),
    report_card: new Set(["read", "export"]),
    qr_ids: new Set(["read", "export"]),
    audit_log: new Set(["read"]),
  },
  teacher: {
    student: new Set(["read", "create", "update"]),
    marks: new Set(["read", "create", "update"]),
    attendance: new Set(["read", "create", "update"]),
    fln: new Set(["read", "create", "update"]),
    mtr: new Set(["read", "create", "update"]),
    settings: new Set(["read"]),
    users: new Set(),
    backup: new Set(),
    import: new Set(),
    report_card: new Set(["read", "export"]),
    qr_ids: new Set(["read", "export"]),
    audit_log: new Set(),
  },
  viewer: {
    student: new Set(["read"]),
    marks: new Set(["read"]),
    attendance: new Set(["read"]),
    fln: new Set(["read"]),
    mtr: new Set(["read"]),
    settings: new Set(["read"]),
    users: new Set(),
    backup: new Set(),
    import: new Set(),
    report_card: new Set(["read"]),
    qr_ids: new Set(["read"]),
    audit_log: new Set(),
  },
};

function deny(reason: string, code: AuthzErrorCode): Decision {
  return { allow: false, reason, code };
}

function allow(reason = "অনুমোদিত"): Decision {
  return { allow: true, reason };
}

/**
 * Pure, deny-by-default authorization evaluator.
 */
export function can(
  actor: Actor | null | undefined,
  action: Action,
  resource: ResourceRef,
): Decision {
  if (!actor) {
    return deny("অনুমোদন নেই: অনুগ্রহ করে লগইন করুন", "UNAUTHENTICATED");
  }
  if (actor.approved !== true) {
    return deny("অ্যাকাউন্ট এখনো অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে", "UNAPPROVED");
  }

  const schoolCheck = parseSchoolId(actor.scope?.schoolId);
  if (!schoolCheck.ok) {
    return deny("অবৈধ বিদ্যালয় পরিসর (schoolId)", "CROSS_SCHOOL");
  }

  // Enforce school boundary whenever resource targets a schoolId
  if (
    resource.schoolId !== undefined &&
    resource.schoolId !== actor.scope.schoolId
  ) {
    return deny("অন্য বিদ্যালয়ের তথ্যে প্রবেশাধিকার নেই", "CROSS_SCHOOL");
  }

  if (actor.customPrivileges !== undefined) {
    const customPrivs: readonly AccessPrivilege[] = actor.customPrivileges;
    const hasCoreRead =
      action === "read" && CORE_READ_RESOURCES.has(resource.type);
    const hasCustomGrant = customPrivs.some((priv: AccessPrivilege) => {
      const grants = PRIVILEGE_GRANTS[priv];
      return (
        grants !== undefined &&
        grants.some(([r, a]) => r === resource.type && a === action)
      );
    });
    if (!hasCoreRead && !hasCustomGrant) {
      return deny(
        `আপনার নির্বাচিত অ্যাক্সেস অনুমতিতে ${resource.type}:${action} অন্তর্ভুক্ত নয়`,
        "FORBIDDEN",
      );
    }
  } else {
    const roleMatrix = Object.prototype.hasOwnProperty.call(
      PERMISSION_MATRIX,
      actor.role,
    )
      ? PERMISSION_MATRIX[actor.role]
      : undefined;
    const allowedActions = roleMatrix ? roleMatrix[resource.type] : undefined;

    if (!allowedActions || !allowedActions.has(action)) {
      return deny(
        `${actor.role} ভূমিকার জন্য ${resource.type}:${action} অনুমোদিত নয়`,
        "FORBIDDEN",
      );
    }
  }

  // Class scope enforcement for non-"all" scoped actors (e.g., teachers)
  if (
    CLASS_SCOPED_RESOURCES.has(resource.type) &&
    actor.scope.classIds !== "all"
  ) {
    if (resource.classId !== undefined) {
      const classCheck = parseClassId(resource.classId);
      if (!classCheck.ok || !actor.scope.classIds.includes(classCheck.value)) {
        return deny(
          `শ্রেণি ${String(resource.classId)}-এ আপনার অনুমোদন নেই`,
          "UNASSIGNED_CLASS",
        );
      }
    } else if (WRITE_ACTIONS.has(action)) {
      return deny(
        "শ্রেণি-সীমিত ব্যবহারকারীর জন্য নির্দিষ্ট classId আবশ্যক",
        "UNASSIGNED_CLASS",
      );
    }
  }

  return allow(`${actor.role}:${resource.type}:${action} অনুমোদিত`);
}

/**
 * Throws AuthzError if `can(actor, action, resource)` denies the request.
 */
export function assertCan(
  actor: Actor | null | undefined,
  action: Action,
  resource: ResourceRef,
): void {
  const decision = can(actor, action, resource);
  if (!decision.allow) {
    throw new AuthzError(decision);
  }
}

export interface SessionBackedUserInput {
  id: string;
  role: Role;
  approved?: boolean | undefined;
  schoolId?: string | undefined;
  school_id?: string | undefined;
  school?: { id?: string | undefined } | undefined;
  assignedClassIds?: readonly number[] | "all" | undefined;
  customPrivileges?: readonly AccessPrivilege[] | undefined;
}

/**
 * Derives a verified Actor solely from an authenticated session-backed user/profile row.
 * Deny-by-default:
 * - Unapproved users (approved !== true) or invalid IDs yield `null`.
 * - `teacher` defaults to empty `[]` unless valid class IDs are explicitly assigned.
 * - `admin` and `head_teacher` receive `"all"` class scope inside their school.
 * - `viewer` has `"all"` read scope (all mutations denied by matrix).
 */
export function deriveActorFromVerifiedUser(
  user: SessionBackedUserInput | null | undefined,
): Actor | null {
  if (!user || user.approved !== true) return null;

  const userIdRes = parseUserId(user.id);
  const rawSchoolId = user.school?.id ?? user.schoolId ?? user.school_id;
  const schoolIdRes = parseSchoolId(rawSchoolId);
  if (!userIdRes.ok || !schoolIdRes.ok) return null;

  if (!Object.prototype.hasOwnProperty.call(PERMISSION_MATRIX, user.role)) {
    return null;
  }

  let classIds: readonly ClassId[] | "all";
  if (
    user.role === "admin" ||
    user.role === "head_teacher" ||
    user.role === "viewer"
  ) {
    classIds = "all";
  } else {
    // Teacher: deny by default unless explicit classIds (or "all") are assigned
    if (user.assignedClassIds === "all") {
      classIds = "all";
    } else if (Array.isArray(user.assignedClassIds)) {
      const valid: ClassId[] = [];
      for (const cid of user.assignedClassIds) {
        const cRes = parseClassId(cid);
        if (cRes.ok && !valid.includes(cRes.value)) {
          valid.push(cRes.value);
        }
      }
      classIds = valid;
    } else {
      classIds = [];
    }
  }

  const customPrivileges = Array.isArray(user.customPrivileges)
    ? user.customPrivileges.filter((p): p is AccessPrivilege =>
        VALID_ACCESS_PRIVILEGES.has(p),
      )
    : undefined;

  return {
    userId: userIdRes.value,
    role: user.role,
    approved: true,
    scope: {
      schoolId: schoolIdRes.value,
      classIds,
    },
    ...(customPrivileges !== undefined ? { customPrivileges } : {}),
  };
}
