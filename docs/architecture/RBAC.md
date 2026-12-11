# Role-Based Access Control (RBAC) & Tenant Scope

This document defines the canonical role model, tenant/class scope, deny-by-default permission matrix enforced by [`src/auth/policy.ts`](file:///home/neo/Music/students-tracker/src/auth/policy.ts), service-layer `AuthzError` enforcement, verified session actor derivation, and Supabase RLS parity.

---

## 1. Roles & Scope Model

### Roles (`Role`)

| Role           | Bengali Label | Intended Persona                           | Default Class Scope                                          |
| -------------- | ------------- | ------------------------------------------ | ------------------------------------------------------------ |
| `admin`        | অ্যাডমিন       | School System Administrator                | `"all"` classes in `schoolId`                                |
| `head_teacher` | প্রধান শিক্ষক   | Head Teacher / Instructional Lead          | `"all"` classes in `schoolId`                                |
| `teacher`      | সহকারী শিক্ষক  | Class / Subject Teacher                    | Assigned `classIds: ClassId[]` only (default `[]` on signup) |
| `viewer`       | দর্শক          | Read-only Observer (e.g., SMC / Inspector) | `"all"` classes in `schoolId` (read-only)                    |

### Scope (`Scope`)

```ts
export interface Scope {
  readonly schoolId: SchoolId;
  readonly classIds: readonly ClassId[] | "all";
}
```

- **School Boundary (`schoolId`):** Mandatory on every authenticated `Actor`, every scoped repository query, and every Supabase RLS policy. Cross-school access is **always denied** (`CROSS_SCHOOL`).
- **Class Boundary (`classIds`):** Teachers may read/write class-bound resources **only** when `resource.classId` is in `actor.scope.classIds`. Any write without a concrete `classId` or targeting an unassigned `classId` is **denied** (`UNASSIGNED_CLASS`).
- **Verification Requirement:** `Actor` requires `approved === true` loaded from a verified session backed by stored `users` state (never synthesized on DB timeout, never read from URL query params or client-side flags).

---

## 2. Permission Matrix (`action x role x resource`)

**Actions:**

- `read` — View lists/details/analytics within allowed scope
- `create` — Create new records
- `update` — Modify existing records
- `delete` — Permanently delete records
- `export` — Export printable/PDF/QR/backup/CSV artifacts
- `import` — Bulk import external `.xlsx`/`.csv`/`.json` data or demo dataset
- `restore` — Overwrite school data from a backup or snapshot
- `manage` — Approve/reject accounts, change roles, assign `classIds`, delete users
- `reset` — Destructive school reset (`manualFactoryReset`)

Every `(role, resource, action)` triple not explicitly marked **Allow** below is **DENY** by default.

### Full Matrix

| Resource          | `admin`                                        | `head_teacher`                                 | `teacher` (assigned `classIds` only)                              | `viewer` |
| ----------------- | ---------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- | -------- |
| **`student`**     | `read`, `create`, `update`, `delete`, `export` | `read`, `create`, `update`, `delete`, `export` | `read`, `create`, `update` _(assigned classes only; no `delete`)_ | `read`   |
| **`marks`**       | `read`, `create`, `update`, `delete`           | `read`, `create`, `update`, `delete`           | `read`, `create`, `update` _(assigned classes only)_              | `read`   |
| **`attendance`**  | `read`, `create`, `update`, `delete`           | `read`, `create`, `update`, `delete`           | `read`, `create`, `update` _(assigned classes only)_              | `read`   |
| **`fln`**         | `read`, `create`, `update`, `delete`           | `read`, `create`, `update`, `delete`           | `read`, `create`, `update` _(assigned classes only)_              | `read`   |
| **`mtr`**         | `read`, `create`, `update`, `delete`           | `read`, `create`, `update`, `delete`           | `read`, `create`, `update` _(assigned classes only)_              | `read`   |
| **`report_card`** | `read`, `export`                               | `read`, `export`                               | `read`, `export` _(assigned classes only)_                        | `read`   |
| **`qr_ids`**      | `read`, `export`                               | `read`, `export`                               | `read`, `export` _(assigned classes only)_                        | `read`   |
| **`settings`**    | `read`, `update`, `reset`                      | `read`, `update` _(no `reset`)_                | `read` _(grading scale/classes read-only)_                        | `read`   |
| **`users`**       | `read`, `manage`                               | `read` _(no `manage`)_                         | Deny                                                              | Deny     |
| **`backup`**      | `read`, `export`, `restore`                    | `read`, `export` _(no `restore`)_              | Deny                                                              | Deny     |
| **`import`**      | `read`, `import`                               | `read`, `import`                               | Deny                                                              | Deny     |
| **`audit_log`**   | `read`                                         | `read`                                         | Deny                                                              | Deny     |

---

## 3. Enforcement Architecture & Privilege-Escalation Guards

1. **Pure Policy (`src/auth/policy.ts`):** Single source of truth used by services, route guards, and UI visibility checks.
2. **Service Layer (`src/services/`):** Every mutation and read use-case calls `assertCan(actor, action, resource)` before touching storage. Direct calls by an unauthorized actor throw `AuthzError` regardless of UI state.
3. **Scoped Repositories (`src/repositories/scopedRepo.ts`):** `createScopedRepositories(scope)` binds every Dexie query to `scope.schoolId` and filters class-bound tables to `scope.classIds`. Unscoped queries do not compile.
4. **Route Guards (`ProtectedRoute.tsx`):** Every `/app/*` route passes its required `(resource, action)` policy descriptor rather than ad-hoc booleans, using the verified session's `actor`.
5. **Signup & Session Hardening:**
   - Signups after first-run admin bootstrap always create `role: "teacher"`, `approved: false`, `assignedClassIds: []`. Supplying `role`, `approved`, or `assignedClassIds` overrides throws `AuthzError`.
   - `AuthContext` timeout/DB errors fail closed (`actor = null`, `profile = null`) instead of synthesizing a fallback teacher session.
   - Only an `admin` inside the same school may approve users, change roles, or assign `classIds`; last-admin demotion/self-deletion is blocked.
6. **Audit Logging:** All privileged actions (`student` writes/deletes, `marks`/`attendance`/`fln`/`mtr` mutations, `settings` updates/resets, `users` approvals/role changes/deletions, `backup` exports/restores, `import`, and `report_card`/`qr_ids` exports) write an immutable audit entry `{ schoolId, actorId, actorRole, action, resourceType, resourceId, classId, beforeHash, afterHash, timestamp }`.
7. **Supabase RLS (`supabase/migrations/20261129000001_rbac_rls.sql`):** `FORCE ROW LEVEL SECURITY` with per-table policies checking verified `school_id`, `approved`, `role`, and `assigned_class_ids`.
