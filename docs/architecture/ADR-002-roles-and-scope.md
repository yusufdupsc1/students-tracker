# ADR-002: Role-Based Access Control (RBAC) & Tenant (`schoolId`) Scope

- **Status:** Proposed
- **Date:** 2026-11-29
- **Context Audit:** [`AUDIT.md`](AUDIT.md) (Sections 4 & 5)

---

## Context

Today, `"admin" | "teacher" | "viewer"` roles exist in `LocalUser` and `AdminDashboard`, but:
1. Only `/app/admin` checks `role === "admin"`, and only in the UI (`ProtectedRoute`, `Layout`, `AdminDashboard`).
2. `"viewer"` has unrestricted access to every data mutation, import, backup restore, settings edit, and `manualFactoryReset()`.
3. `AuthContext` synthesizes a fallback `role: "teacher", school_id: "school"` profile on a 4s DB timeout — escalating `"viewer"` / stale sessions and downgrading `"admin"`.
4. `AdminDashboard` queries `db.users.toArray()` without `schoolId` filtering and allows demoting the last `"admin"`.
5. Multiple tables use global `.clear()` and non-tenant-prefixed primary keys (`minPercent`, `1..5`, `${classId}_${roll}`), while 15+ files hardcode `db.school.get("school")` or query unscoped.

---

## Decision

### 1. Deny-by-Default RBAC Policy Matrix

Every service use-case requires a verified `ActorContext` (`{ userId, role, approved: true, schoolId }`). Unauthenticated or unapproved (`approved !== true`) actors are denied with `AuthError` / `ForbiddenError`.

| Capability | `viewer` | `teacher` | `admin` |
|---|---|---|---|
| Read own school dashboard, roster, report cards, search, QR IDs, heatmaps | Allow | Allow | Allow |
| Export plaintext/encrypted reports & backups | Deny (or explicit read-export opt-in; default **Deny** for plaintext PII) | Allow (encrypted); **Deny** or audit-logged | Allow |
| Create/update student marks, FLN rubrics, MTR, daily attendance | **Deny** | Allow | Allow |
| Add/edit/delete students (`ClassRoster` / manual entry) | **Deny** | Allow | Allow |
| Edit school profile, grading scale, class subjects (`Settings`) | **Deny** | **Deny** | Allow |
| Bulk import (`.xlsx`/`.csv`/`.json`), restore backup/snapshot, load demo data | **Deny** | **Deny** | Allow |
| Factory reset (`manualFactoryReset`) | **Deny** | **Deny** | Allow |
| Approve/reject teachers, change roles, delete users (`AdminDashboard`) | **Deny** | **Deny** | Allow |
| Change own password | Allow (self only) | Allow (self only) | Allow (self only) |

### 2. Fail-Closed Session & Timeout Handling (`AuthContext`)

- **Remove** the synthetic `{ role: "teacher", school_id: "school" }` fallback on `loadProfileLocal` timeout (`src/contexts/AuthContext.tsx:149-172`).
- If DB initialization or profile load fails or times out:
  - Keep `profile = null`, set `dbInitError` / `sessionState = "unavailable"`, and render a non-destructive retry/recovery screen (never grant implicit `"teacher"` privileges and never silently log in an unapproved or deleted account).
- Persist no authoritative role claims in mutable client flags; derive `ActorContext` from the verified `users` record (`approved === true`) in Dexie (and in future Supabase JWT/RLS `app_metadata` + `school_memberships`).

### 3. Last-Admin & Self-Lockout Invariants

In `adminService` inside a single `db.transaction("rw", db.users, ...)`:
- Reject self-deletion (`targetId === actor.userId`).
- Reject self-demotion from `"admin"` if it would leave `< 1` approved `"admin"` in `actor.schoolId`.
- Reject changing any user's role away from `"admin"`, rejecting/deleting any user, or revoking approval if `approvedAdminCount(actor.schoolId) <= 1`.
- Reject cross-school user management (`target.schoolId !== actor.schoolId`).

### 4. Strict `schoolId` Tenant Isolation

1. **No hardcoded `"school"` lookups in UI/services:** Derive `schoolId` strictly from `ActorContext.schoolId` (falling back to `SCHOOL_ID` only during initial first-run bootstrap before any user exists).
2. **Scoped queries & writes everywhere:** Every repository read (`listStudents`, `getSchool`, `listUsers`, etc.) requires `schoolId` and queries by the `schoolId` index.
3. **Replace global `.clear()` with scoped deletes:** `applyImport`, `applyBackup`, `seedDemoData`, and `saveGradingScale` must delete only rows matching `actor.schoolId` (`where("schoolId").equals(actor.schoolId).delete()`) inside a single transaction.
4. **Tenant-safe Primary Keys (next Dexie schema version):**
   - For multi-tenant readiness (and Supabase row uniqueness), scope composite keys by `schoolId` or use UUID primary keys with unique compound indexes `&[schoolId+classId+roll]`, `&[schoolId+minPercent]`, `&[schoolId+id]` (migrated cleanly via a versioned Dexie `upgrade()` + migration tests from every prior schema version, never editing shipped v1–v13 blocks).
5. **UI Read-Only Mode for `viewer`:**
   - `ProtectedRoute` accepts `allowedRoles` per route (e.g., `/app/settings`, `/app/import`, `/app/admin` restricted appropriately; `/app/data-entry`, `/app/fln-entry` hidden/redirected or read-only for `viewer`).
   - Action buttons (edit/delete/reset/import) are hidden or disabled for `viewer` in UI **in addition to** mandatory service-layer `ForbiddenError` enforcement.

---

## Consequences

- **Positive:** Eliminates silent privilege escalation on slow Android devices, protects destructive/admin operations from `viewer` accounts, prevents last-admin lockout, and prepares local IndexedDB keys/queries for multi-school Supabase RLS.
- **Negative:** Requires passing `ActorContext` into every service call and updating existing tests that call `marksEntry` / `backup` / `importXlsx` without an actor (test helpers can provide an explicit `testAdminActor` / `testTeacherActor`).
