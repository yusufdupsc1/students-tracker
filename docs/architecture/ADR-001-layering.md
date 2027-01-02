# ADR-001: Strict 5-Layer Architecture & Dependency Direction

- **Status:** Proposed
- **Date:** 2026-11-29
- **Context Audit:** [`AUDIT.md`](AUDIT.md) (Sections 1 & 5)
- **Related Prior ADRs:** [`docs/adr/0001`](../adr/0001-offline-first-data-architecture.md)

---

## Context

`AUDIT.md` identified 23 UI and entry files (`15` pages, `6` components, `App.tsx`, `main.tsx`) directly importing `db` (`src/db/schema.ts`) or `dexie-react-hooks`, alongside mixed-responsibility `src/lib/*` modules where pure domain math (`attendance.ts`, `attendanceAnalytics.ts`, `encryptedBackup.ts`) transitively imports Dexie, Service Worker APIs, and DOM APIs.

Without strict layering:
1. Role/scope checks and input validation cannot be enforced uniformly before writes.
2. Duplicate write logic (`ClassRoster.handleSave` vs `Import.handleManualSave`) diverges and drops cascade deletes.
3. Introducing outbox queueing or Supabase synchronization requires touching 23 UI files.

---

## Decision

Enforce a **strict 5-layer downward-only dependency hierarchy** inside `src/`:

```text
UI (src/pages/, src/components/, src/App.tsx)
  │  renders JSX, handles local UI state & accessibility; NO db/Dexie/Supabase imports
  ▼
Hooks (src/hooks/, src/contexts/)
  │  adapts reactive queries & service mutations for React; NO direct Dexie table writes
  ▼
Services / Use-Cases (src/services/)
  │  orchestrates authz -> validation -> atomic repo tx -> outbox -> observability
  ▼
Domain (src/domain/)
  │  100% pure TypeScript: grading, FLN/MTR math, schemas, typed AppError, RBAC policy
  ▼
Repositories (src/repositories/)
     sole owners of Dexie (`src/db/`) and remote gateway (`Supabase`) I/O
```

### Layer Contracts

1. **`src/domain/` (Pure — zero side effects):**
   - Contains entities/types, pure pedagogical calculations (`calculations`, `classes`, `flnSkills`, `flnAnalytics`, `attendanceAnalytics`, pure `attendance` aggregators), `numerals`, `phone`, `sanitization`, `importSchema`, `importDiff`, `APP_VERSION`, RBAC `permissions.ts`, and typed `AppError` (`AuthError`, `ForbiddenError`, `ValidationError`, `ConflictError`, `NotFoundError`, `PersistenceError`).
   - Forbidden imports: `dexie`, `src/db`, `src/repositories`, `src/services`, `react`, `window`/`document`/`localStorage`/`crypto.subtle` (crypto adapters live in `repositories` or `infrastructure`).

2. **`src/repositories/` (Storage & External Gateways):**
   - Owns all Dexie queries/transactions, `localStorage` session/theme storage, Web Locks (`withDatabaseLock`), `BroadcastChannel`, snapshot store, and future Supabase client.
   - Enforces `schoolId` scoping on every read/write/clear method (no unscoped `.clear()` or `.toArray()` exposed to upper layers).
   - Never contains UI alerts, `window.confirm`, or React state.

3. **`src/services/` (Use-Cases):**
   - Every write use-case accepts an explicit `ActorContext` (`{ userId, role, approved, schoolId }`) and enforces the **5-step write pipeline**:
     1. **Authorize:** deny-by-default RBAC + `approved === true` + `schoolId` match (`ForbiddenError`).
     2. **Validate:** runtime boundary validation via `domain` validators (`ValidationError`).
     3. **Atomic & Idempotent Execute:** single `db.transaction("rw", ...)` via repository with deterministic keys/upserts (and snapshot capture inside or coordinated safely under `withDatabaseLock`).
     4. **Enqueue Sync (when enabled):** write `_syncOutbox` record inside the **same** Dexie transaction.
     5. **Observe:** structured mutation log / error telemetry; never swallow errors or return fake defaults.

4. **`src/hooks/` & `src/contexts/`:**
   - Provide reactive read hooks (`useStudents`, `useClasses`, `useSchool`, etc.) wrapping repository live-query subscriptions, and mutation hooks calling `services/` and mapping typed `AppError`s to UI state.

5. **`src/pages/` & `src/components/` (UI):**
   - Forbidden from importing `dexie`, `dexie-react-hooks`, `src/db/*`, or `src/repositories/*`.
   - File downloads (`Blob`/anchor) and `window.confirm` stay in UI/browser adapters, never inside domain or repository parsers.

### Enforcement

- Add ESLint `no-restricted-imports` rules per folder (`src/pages/**`, `src/components/**`, `src/hooks/**`, `src/services/**`, `src/domain/**`) so violations fail `npm run lint` automatically.

---

## Migration Strategy (Incremental, Non-Breaking)

1. Introduce `src/domain/errors.ts` and split pure functions out of `attendance.ts`, `schoolScope.ts`, and `factoryReset.ts` (`APP_VERSION` moved to `src/domain/version.ts`).
2. Introduce `src/repositories/` per aggregate (`studentRepo`, `classRepo`, `schoolRepo`, `gradingScaleRepo`, `attendanceRepo`, `flnRepo`, `mtrRepo`, `userRepo`, `snapshotRepo`).
3. Introduce `src/services/` (`marksService`, `studentService`, `attendanceService`, `importBackupService`, `settingsService`, `adminService`, `authService`).
4. Migrate the 8 Read+Write UI files first (`AttendanceTrendWidget`, `AdminDashboard`, `ClassRoster`, `DataEntryConsole`, `FLNRubricEntry`, `Import`, `MtrTracking`, `Settings`), then the 14 Read-only UI files + `App.tsx`, then enable strict ESLint `no-restricted-imports`.

---

## Consequences

- **Positive:** Single enforcement point for RBAC, tenant scoping, validation, transactions, and sync outbox; eliminates duplicated student-save and bulk-loop bugs; keeps domain logic trivially unit-testable without `fake-indexeddb`.
- **Negative:** Short-term refactor effort across 23 UI files and `src/lib/*`; requires discipline around `ActorContext` threading.
