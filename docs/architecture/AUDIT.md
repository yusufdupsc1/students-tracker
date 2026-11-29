# Architecture & Security Audit — `students-tracker`

**Date:** 2026-11-29  
**Branch:** `fix/architecture-audit`  
**Scope:** Static audit of `src/` against target invariants:
- Layering: `UI -> hooks -> services -> domain -> repositories` (downward imports only)
- Security: deny-by-default, boundary validation, typed errors, authorized/validated/atomic/idempotent/observable write paths
- Sync & Scope: Dexie -> Supabase sync design, role model, `schoolId` isolation

---

## 1. Actual Layer Map

No `services/`, `domain/`, or `repositories/` layers exist today. Business logic, validation, DOM/file I/O, auth, and Dexie persistence are co-located in `src/lib/` and `src/db/`, while UI pages and components import `db` (`src/db/schema.ts`) and `useLiveQuery` (`dexie-react-hooks`) directly.

### 1.1 Direct DB Access from UI & App Shell (23 files)

Out of 44 non-test UI/entry files (`src/App.tsx`, `src/main.tsx`, 20 components, 22 pages), **23 files** directly import `src/db/schema` or `dexie-react-hooks`:

| Layer | Total non-test files | Direct DB files | Breakdown |
|---|---:|---:|---|
| Pages (`src/pages/`) | 22 | **15** | 7 Read+Write, 8 Read-only |
| Components (`src/components/`) | 20 | **6** | 1 Read+Write, 5 Read-only |
| App Shell / Entry (`src/`) | 2 | **2** | 1 Read (`App.tsx`), 1 Lifecycle (`main.tsx`) |
| **Total** | **44** | **23** | **8 Read+Write, 14 Read-only, 1 Lifecycle** |

#### Exact File List

**Pages (`src/pages/` — 15 files):**
1. `src/pages/AdminDashboard.tsx` — **R/W**: `useLiveQuery` on `db.users`, `db.school`, `db.students`, `db.classes` (L31–34); direct `db.users.update` (L93) & `db.users.delete` (L127).
2. `src/pages/ClassRoster.tsx` — **R/W**: `useLiveQuery` + imperative `get` on `db.classes`, `db.students`, `db.gradingScale`, `db.school`, `db.attendance`, `db.snapshots` (L172–243, 334, 400, 408, 517, 605, 708, 712, 776, 781); direct multi-table `db.transaction` (L441–493, 520–529) & direct `db.students.put` (L632, 729, 800).
3. `src/pages/DailyAttendance.tsx` — **R**: `useLiveQuery` on `db.school`, `db.classes`, `db.students`, `db.attendance` (L16–37).
4. `src/pages/Dashboard.tsx` — **R**: `useLiveQuery` on `db.classes`, `db.students`, `db.gradingScale`, `db.attendance`, `db.school` (L44–78).
5. `src/pages/DataEntryConsole.tsx` — **R/W**: `useLiveQuery` + `get` on `db.classes`, `db.students`, `db.gradingScale`, `db.snapshots` (L112–132, 395, 400, 462, 467); direct `db.students.put` in bulk loops (L421, 487). Also calls `saveStudentTermMarks`.
6. `src/pages/FLNCommandCenter.tsx` — **R**: `useLiveQuery` on `db.students`, `db.classes`, `db.flnPhases`, `db.attendance`, `db.school` (L67–95).
7. `src/pages/FLNRubricEntry.tsx` — **R/W**: `useLiveQuery` + `orderBy` on `db.school`, `db.classes`, `db.students`, `db.flnPhases`, `db.snapshots` (L133–155, 503, 569); direct `db.flnPhases.put` in bulk loops (L518, 585). Also calls `saveFlnPhaseBatch`.
8. `src/pages/Import.tsx` — **R/W**: `useLiveQuery` + `get` on `db.classes`, `db.snapshots`, `db.students`, `db.flnPhases`, `db.mtrRecords` (L91–127, 388, 430); direct `db.transaction` on `db.students`, `db.mtrRecords` (L454–473). Also calls `applyImport`, `applyBackup`, `seedDemoData`, `captureSnapshot`, `restoreSnapshot`.
9. `src/pages/MtrTracking.tsx` — **R/W**: `useLiveQuery` on `db.classes`, `db.students`, `db.mtrRecords`, `db.school` (L134–175); direct `db.transaction` + `db.mtrRecords.put` (L229–241).
10. `src/pages/QrIds.tsx` — **R**: `useLiveQuery` on `db.classes`, `db.students` (L15–37).
11. `src/pages/ReportCard.tsx` — **R**: `useLiveQuery` on `db.classes`, `db.students`, `db.gradingScale`, `db.school`, `db.flnPhases`, `db.attendance` (L1154–1224).
12. `src/pages/Settings.tsx` — **R/W**: `useLiveQuery` on `db.students`, `db.flnPhases`, `db.mtrRecords`, `db.snapshots`, `db.school`, `db.gradingScale`, `db.classes` (L68–185); direct `db.school.put` (L81, 86), `db.transaction` + `db.gradingScale.clear/bulkPut` (L115–118), `db.classes.bulkPut` (L199). Also calls `manualFactoryReset`.
13. `src/pages/Signup.tsx` — **R**: `db.school.get("school")` (L39).
14. `src/pages/SkillGapHeatmap.tsx` — **R**: `useLiveQuery` on `db.school`, `db.classes`, `db.students`, `db.flnPhases`, `db.attendance` (L72–100).
15. `src/pages/StudentSearch.tsx` — **R**: `useLiveQuery` on `db.students`, `db.classes`, `db.gradingScale`, `db.mtrRecords`, `db.attendance` (L98–132).

*(Pages without direct `db` import: `DashboardCharts.tsx`, `Landing.tsx`, `Login.tsx` [calls `isFirstRunSetup` from `lib/localAuth`], `NotFound.tsx`, plus dev-only `FontTest.tsx`, `TokenShowcase.tsx`, `TypographyLab.tsx`.)*

**Components (`src/components/` — 6 files):**
1. `src/components/AttendanceTrendWidget.tsx` — **R/W**: `useLiveQuery(() => db.attendance.toArray())` (L30–36); direct `db.students.update(...)` (L87–89).
2. `src/components/AttendanceWidget.tsx` — **R**: `useLiveQuery` on `db.attendance` (L78–85). Writes via `saveClassAttendance`.
3. `src/components/CommandPalette.tsx` — **R**: `useLiveQuery(() => db.students.toArray())` (L33).
4. `src/components/FLNMarkEntryModal.tsx` — **R**: `useLiveQuery(() => db.flnPhases.get(...))` (L99–107). Writes via `saveStudentTermMarks` and `saveFlnRubricScores`.
5. `src/components/Layout.tsx` — **R**: `useLiveQuery(() => db.school.get("school"))` (L116).
6. `src/components/SkillGapHeatmapSection.tsx` — **R**: `useLiveQuery(() => db.attendance.toArray())` (L73–79).

*(Notable: `src/components/FLN10SkillEntryPanel.tsx` does not import `db`, calling `saveFlnPhaseBatch` from `src/lib/marksEntry.ts`.)*

**App Shell / Entry (`src/` — 2 files):**
1. `src/App.tsx` — **R**: `useLiveQuery(() => db.school.get("school"))` (L85).
2. `src/main.tsx` — **Lifecycle**: `openDatabaseSafely`, `db.isOpen()`, `seedDatabase`, `normalizeSchoolId`, `allyFactoryResetIfNeeded`.

*(Context: `src/contexts/AuthContext.tsx` imports `DB_INIT_TIMEOUT_MS` and `SafeDbOpenResult` from `src/db/schema.ts` and calls `src/lib/localAuth.ts`, which directly accesses `db.users`, `db.school`, and `localStorage`.)*

### 1.2 Layer Violations inside `src/lib/` & `src/db/`

- **Pure domain co-located with Dexie writes:** `src/lib/attendance.ts` mixes pure analytics (`computeStudentAttendanceRate`, `summarizeAttendance`) with `saveClassAttendance` (`db.attendance` + `db.students`). As a result, `src/lib/attendanceAnalytics.ts` transitively pulls in `db/schema`.
- **Crypto module coupled to DB/SW reset module:** `src/lib/encryptedBackup.ts` imports `APP_VERSION` from `src/lib/factoryReset.ts`, transitively pulling in `db/schema` and DOM/SW APIs.
- **Parsers coupled to DB + DOM:** `src/lib/importCsv.ts`, `src/lib/importJson.ts`, `src/lib/importXlsx.ts`, and `src/lib/backup.ts` combine parsing/validation with Dexie queries/writes, `localStorage`, and `document.createElement("a")` file downloads.
- **Dead / orphaned persistence artifacts:** `db.localProfiles` in `src/db/schema.ts` (v7–v13) has **0 readers and 0 writers** anywhere in `src/`. `withDatabaseLock`, `notifyCrossTabMutation`, `subscribeCrossTabSync` in `src/lib/persistence.ts` have **0 production callers**.

---

## 2. Write-Path Inventory (Dexie & Supabase)

**Supabase write paths:** **0 (Absent).** `@supabase/supabase-js` is not installed and `src/lib/supabase.ts` does not exist.  
**Dexie / IndexedDB write paths:** **35 distinct mutation sites** across schema/seed/lib/UI:

| # | Function / Handler (`File:Line`) | Mutated Table(s) / Store(s) | Caller(s) | Role check? | Validation? | Transaction? | Idempotent? | Retried? | Logged? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `AppDB.version(9).upgrade` (`src/db/schema.ts:180`) | `classes`, `_mig_localProfiles`, `meta` | Dexie open | N/A (boot) | Partial (`Array.isArray`) | Yes (IDB upgrade) | Yes | No | No |
| 2 | `AppDB.version(11).upgrade` (`src/db/schema.ts:258`) | `localProfiles` | Dexie open | N/A (boot) | Checks store exists | Yes (IDB upgrade) | Yes | No | No |
| 3 | `AppDB.version(13).upgrade` (`src/db/schema.ts:304`) | `mtrRecords`, `flnPhases`, `attendance` | Dexie open | N/A (boot) | Checks `studentIds` set | Yes (IDB upgrade) | Yes | No | No |
| 4 | `migrateLegacyV3V4IfNeeded` (`src/db/schema.ts:369`) | IDB stores at v45 (`gradingScale`, `classes`, `students`, `mtrRecords`) | `AppDB.open()` | N/A (boot) | Checks version <= 40 | Yes (raw IDB tx) | Yes (guarded by v<=40) | No | No (swallows `putReq.onerror`) |
| 5 | `seedDatabase` (`src/db/seed.ts:118`) | `meta`, `school`, `gradingScale`, `classes` | `main.tsx` | N/A (boot) | Checks `initialSeedDone` + counts | Yes (`rw` 4 tables) | Yes | No | No |
| 6 | `seedDemoData` (`src/db/seedReal.ts:41`) | `school`, `gradingScale`, `classes`, `students`, `flnPhases` | `Import.tsx` | **No** | Partial (filters roll/classId, FLN skill keys) | Yes (`rw` 5 tables) | Conditional (`replace`) | No | No |
| 7 | `captureSnapshot` (`src/db/snapshots.ts:7`) | `snapshots` | `restoreSnapshot`, `applyImport`, `ClassRoster`, `DataEntryConsole`, `FLNRubricEntry`, `Import` | **No** | Size guard (`>4MB` silently skipped) | Yes (`rw` `snapshots`) | No (adds new row) | No | Warn only on >4MB skip |
| 8 | `restoreSnapshot` (`src/db/snapshots.ts:32`) | `snapshots` + 7 domain tables (via `applyBackup`) | `ClassRoster`, `DataEntryConsole`, `FLNRubricEntry`, `Import` | **No** | Checks snap exists + `applyBackup` | **Split** (2 separate txs) | Mostly (adds undo-of-undo) | No | No |
| 9 | `normalizeSchoolId` (`src/lib/schoolScope.ts:35`) | `gradingScale`, `classes`, `students`, `mtrRecords`, `flnPhases`, `attendance` | `main.tsx`, `allyFactoryResetIfNeeded` | N/A (boot) | Filters `!r.schoolId` | Yes (`rw` 6 tables) | Yes | No | `console.log` if `fixed > 0` |
| 10 | `allyFactoryResetIfNeeded` (`src/lib/factoryReset.ts:24`) | `localStorage`, `caches`, SW + `normalizeSchoolId` | `main.tsx` | N/A (boot) | Compares `APP_VERSION` | **No** | Yes | No | `console.log`/`error` |
| 11 | `manualFactoryReset` (`src/lib/factoryReset.ts:141`) | Deletes entire `bejkhonda-school` DB + `localStorage` + `caches` + SW | `Settings.tsx` | **No** (any role) | UI `confirm` + `"RESET"` prompt only | **No** | Yes | No | `console.warn` on delete err |
| 12 | `applyBackup` (`src/lib/backup.ts:157`) | `school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `flnPhases`, `attendance` | `restoreSnapshot`, `Import.tsx` | **No** | Yes (JSON, prototype pollution, shapes, drops invalid rows) | Yes (`rw` 7 tables) | Yes (`clear`+`bulkPut`) | No | `console.warn` on dropped rows |
| 13 | `applyImport` (`src/lib/importXlsx.ts:405`) | `school`, `gradingScale`, `classes`, `students` (+ `snapshots`) | `Import.tsx` | **No** | Yes (`ValidatedImport` brand + `validateImportResult`) | **Split** (snapshot outside tx) | Yes (`clear`+`bulkPut`) | No | No |
| 14 | `saveStudentTermMarks` (`src/lib/marksEntry.ts:46`) | `students` | `DataEntryConsole`, `FLNMarkEntryModal` | **No** | Yes (`validateMarkInput`, `parseLocalizedNumber`, `requireAtLeastOne`) | Yes (`rw` `students`) | Yes | No | No |
| 15 | `saveFlnRubricScores` (`src/lib/marksEntry.ts:128`) | `flnPhases` | `FLNMarkEntryModal` | **No** | Yes (`getFLSkills`, `validateMarkInput`, `requireAtLeastOne`) | Yes (`rw` `flnPhases`) | Yes | No | No |
| 16 | `saveFlnPhaseBatch` (`src/lib/marksEntry.ts:201`) | `flnPhases` | `FLN10SkillEntryPanel`, `FLNRubricEntry` | **No** | **No** (trusts `scoresPatch` bounds; only checks `patches.length`) | Yes (`rw` `flnPhases`) | Yes | No | No |
| 17 | `saveClassAttendance` (`src/lib/attendance.ts:27`) | `attendance`, `students` | `AttendanceWidget` | **No** | Partial (ISO date + non-empty; no status enum/FK check) | Yes (`rw` 2 tables) | Yes | No | No |
| 18 | `signUpLocal` (`src/lib/localAuth.ts:544`) | `school`, `users` (+ `localStorage` fallback) | `AuthContext.signUp` <- `Signup` | First=admin; next=teacher (`approved=false`) | Yes (email, pass>=6, dup email) | Yes (`rw` 2 tables; catch fallback non-atomic) | No (rejects dup) | No | No |
| 19 | `signInLocal` (`src/lib/localAuth.ts:657`) | `users` (hash upgrade via `saveUserToStore`) | `AuthContext.signIn` <- `Login` | Checks `approved !== false` & lockout | Yes (PBKDF2/legacy verify) | **No** (swallows upgrade err) | Yes | No | No |
| 20 | `changePassword` (`src/lib/localAuth.ts:438`) | `users` (+ clears `localStorage` session) | `AuthContext.changePassword` <- `ChangePasswordCard` | Self (current password check) | Yes (len>=6, verifies old pass) | **No** (read then `put`) | Yes | No | No |
| 21 | `approveUserLocal` (`src/lib/localAuth.ts:520`) | `users` | `AdminDashboard.handleApproveUser` | **No** (UI-only in caller) | Checks user exists | **No** (read then `put`) | Yes | No | No |
| 22 | `rejectUserLocal` (`src/lib/localAuth.ts:531`) | `users` | `AdminDashboard.handleRejectUser` | **No** (UI-only in caller) | **No** (can delete any `userId`, incl. approved admin) | **No** | Yes | No | No |
| 23 | `handleSaveRole` (`src/pages/AdminDashboard.tsx:82`) | `users` (`db.users.update`) | UI form submit | **UI-only** (`if (!isAdmin)`) | **No** (no self/last-admin demotion guard) | **No** | Yes | No | No |
| 24 | `handleDeleteUser` (`src/pages/AdminDashboard.tsx:104`) | `users` (`db.users.delete`) | UI form submit | **UI-only** (`if (!isAdmin)`) | Checks not self & not last admin | **No** (TOCTOU outside tx) | Yes | No | No |
| 25 | `handleSaveAttendance` (`src/components/AttendanceTrendWidget.tsx:77`) | `students` (`db.students.update`) | UI form submit | **No** | Yes (`0..100` finite) | **No** | Yes | No | No |
| 26 | `handleSave` (`src/pages/ClassRoster.tsx:329`) | `students`, `mtrRecords`, `flnPhases`, `attendance` | UI modal save | **No** | Yes (roll, name, att, marks, clash) | Yes (`rw` 4 tables, full cascade) | Yes | No | No |
| 27 | `handleDelete` (`src/pages/ClassRoster.tsx:514`) | `students`, `mtrRecords`, `flnPhases`, `attendance` (+ `snapshots`) | UI button click | **No** | `window.confirm` only | **Split** (`captureSnapshot` before 4-table tx) | Yes | No | No |
| 28 | `saveRowEdits` (`src/pages/ClassRoster.tsx:587`) | `students` (`db.students.put`) | UI blur / Enter | **No** | Partial (relies on cell `validation.isValid`) | **No** (read-modify-write outside tx) | Yes | No | No |
| 29 | `copyFromPreviousTerm` (`src/pages/ClassRoster.tsx:698`) | `students` (+ `snapshots`) | UI button click | **No** | Guards `term !== term1 && !== annual` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 30 | `fillAbsentAsBlank` (`src/pages/ClassRoster.tsx:773`) | `students` (+ `snapshots`) | UI button click | **No** | Guards `term !== annual` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 31 | `copyFromPreviousTerm` (`src/pages/DataEntryConsole.tsx:390`) | `students` (+ `snapshots`) | UI button click | **No** | Guards `term !== term1` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 32 | `fillAbsentAsBlank` (`src/pages/DataEntryConsole.tsx:458`) | `students` (+ `snapshots`) | UI button click | **No** | Guards `!classConfig` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 33 | `copyFromPreviousTerm` (`src/pages/FLNRubricEntry.tsx:492`) | `flnPhases` (+ `snapshots`) | UI button click | **No** | Guards `phase !== baseline` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 34 | `fillAbsentAsBlank` (`src/pages/FLNRubricEntry.tsx:565`) | `flnPhases` (+ `snapshots`) | UI button click | **No** | Guards `!classId || !schoolId` | **No** (N sequential `put`s outside tx) | Yes | No | No |
| 35 | `handleManualSave` (`src/pages/Import.tsx:385`) | `students`, `mtrRecords` | UI modal save | **No** | Yes (roll, name, att, marks, clash) | Yes (`rw` 2 tables; **misses `flnPhases` & `attendance` cascade!**) | Yes | No | No |
| 36 | `flushPendingMtr` (`src/pages/MtrTracking.tsx:217`) | `mtrRecords` | Debounced callback | **No** | **No** (no enum/FK check) | Yes (`rw` `mtrRecords`) | Yes | Partial (in-memory re-queue on error) | No |
| 37 | `saveSchool` (`src/pages/Settings.tsx:80`) | `school` (`db.school.put`) | Debounced callback | **No** | **No** (logo validated separately in input `onChange`) | **No** (2 independent `put`s; swallows 2nd `.catch`) | Yes | No | No |
| 38 | `saveScale` (`src/pages/Settings.tsx:113`) | `gradingScale` (`clear`+`bulkPut`) | Debounced callback | **No** | UI `rowsValid` only (`gpa >= 0` & `remark` unchecked) | Yes (`rw` `gradingScale`, fire-and-forget `void`) | Yes | No | No |
| 39 | `saveClasses` (`src/pages/Settings.tsx:198`) | `classes` (`bulkPut`) | Debounced callback | **No** | **No** (allows empty subject name / negative `fullMarks`) | **No** (fire-and-forget `void`) | Yes | No | No |

*(Note: `saveStudentTermMarks` and `saveFlnRubricScores` do not enforce `schoolId` matching the caller's session; `saveSchool`, `saveScale`, `saveClasses` ignore returned Promises via `void`.)*

---

## 3. Current Sync Design (Dexie -> Supabase)

**Plain assessment: Dexie -> Supabase remote sync is completely absent.**

- **No Supabase client or network sync layer:** `@supabase/supabase-js` is not in `package.json`, `src/lib/supabase.ts` (still referenced in `.env.example:54`) does not exist, zero `fetch` / `XMLHttpRequest` calls exist outside `src/sw.ts` (asset/HTML caching), and `AuthContext.tsx:104-118` actively deletes any legacy `sb-*` / `supabase*` `localStorage` keys on startup.
- **Queueing / Outbox:** **Absent.** `AppDB` has no outbox or sync-queue table (`src/db/schema.ts`). `OfflineBanner.tsx` defines `pendingOutboxCount` and `onRetrySync` props, but `App.tsx:160` mounts `<OfflineBanner />` with no props.
- **Ordering:** **Absent.** No Lamport/HLC clock, monotonic sequence, or mutation log. Only `flnPhases`, `attendance`, `users`, and `meta` even store `updatedAt`; `students`, `mtrRecords`, `classes`, `school`, and `gradingScale` have no `updatedAt` field.
- **Retries:** **Absent** for sync or Dexie writes (except `MtrTracking.tsx:252-265` re-queueing failed patches into an in-memory `Map`, which is lost on tab close/reload).
- **Deduplication:** **Absent** at sync level. Locally, deterministic composite PKs (`${classId}_${roll}`, `${studentId}_${date}`, `${classId}_${roll}_${phase}_${subject}`) prevent duplicate rows on repeated local upserts.
- **Conflict resolution:** **Absent.** `src/components/ConflictResolverDialog.tsx` exists as an unreferenced component (**0 production callers**). Likewise, `withDatabaseLock`, `notifyCrossTabMutation`, and `subscribeCrossTabSync` in `src/lib/persistence.ts` have **0 production callers**, contradicting `docs/SYNC.md`, `docs/ARCHITECTURE.md`, and `docs/adr/0005-offline-sync-and-conflict-policy.md`.
- **Cross-tab & cross-device today:** Cross-tab relies solely on IndexedDB transaction isolation, `AppDB` `versionchange`/`blocked` handlers, and `window` `storage` events for `"bejkhonda-session"` (`AuthContext.tsx:200`) and `"theme"` (`DarkModeToggle.tsx:33`). Cross-device exchange is manual file export/import (`.enc.json`, `.xlsx`, `.csv`, `.json`).

---

## 4. Role Model (Implemented vs. Implied) & `schoolId` Scope Audit

### 4.1 Implied vs. Implemented Role Model

- **Implied / Declared:** `LocalUser.role` (`src/db/schema.ts:36`) and `LocalProfile.role` (`src/types/index.ts:8`) declare 3 roles: `"admin" | "teacher" | "viewer"`, plus `approved?: boolean`. `AdminDashboard.tsx:135-142` labels them:
  - `admin`: "পুরো অ্যাক্সেস" (full access)
  - `teacher`: "শিক্ষক অ্যাক্সেস" (teacher access)
  - `viewer`: "শুধু দেখার অ্যাক্সেস" (read-only access)
- **Implemented Reality:**
  - **First-run signup** (`src/lib/localAuth.ts:585-586`): first user when no approved admin exists becomes `role: "admin", approved: true`; subsequent signups become `role: "teacher", approved: false`.
  - **`ProtectedRoute.tsx:35-38`:** Only enforces `requireAdmin && profile?.role !== "admin"` on `/app/admin` (`App.tsx:242`). Every other `/app/*` route accepts `"viewer"` identically to `"teacher"` and `"admin"`. Does not check `profile.approved !== false` directly (relies on `loadProfileLocal` returning `null`).
  - **`Layout.tsx:356,721`:** Hides `/app/admin` navigation item unless `profile?.role === "admin"`. Shows all write/import/settings links to `"viewer"`.
  - **`AdminDashboard.tsx:48,63,73,85,107`:** UI-only `if (!isAdmin)` guards on `handleApproveUser`, `handleRejectUser`, `handleSaveRole`, `handleDeleteUser`. `localAuth.ts` (`approveUserLocal`, `rejectUserLocal`) and `db.users` have **zero role enforcement** at the service/repository layer.
  - **`AuthContext.tsx:149-172` (Privilege Escalation / Downgrade on Timeout):** If `loadProfileLocal` exceeds `DB_INIT_TIMEOUT_MS` (4000ms), `AuthContext` synthesizes a profile with **hardcoded `role: "teacher"` and `school_id: "school"`**, silently escalating a `"viewer"` (or stale/unapproved session) to `"teacher"` and downgrading an `"admin"`.
  - **Every domain write path (`marksEntry`, `attendance`, `backup`, `importXlsx`, `seedReal`, `factoryReset`, `ClassRoster`, `DataEntryConsole`, `FLNRubricEntry`, `MtrTracking`, `Import`, `Settings`, `AttendanceTrendWidget`):** **Zero role checks.** A `"viewer"` can edit marks, delete students, overwrite backups, and execute `manualFactoryReset()`.

### 4.2 `schoolId` Scoping Audit (Checked vs. NOT Checked)

- `src/lib/schoolScope.ts` defines `SCHOOL_ID = "school"`.
- **Where `schoolId` IS checked:**
  - Read queries in `Dashboard.tsx`, `DailyAttendance.tsx`, `FLNCommandCenter.tsx`, `FLNRubricEntry.tsx`, `DataEntryConsole.tsx`, `SkillGapHeatmap.tsx`, `StudentSearch.tsx`, `QrIds.tsx` (some tables), `ReportCard.tsx` (some tables), `Settings.tsx` (`gradingScale`, `classes`), `Import.tsx` (`classes`).
  - `normalizeSchoolId()` heals rows missing `schoolId` on boot by stamping `"school"`.
- **Where `schoolId` is NOT checked / broken:**
  1. **Hardcoded `"school"` key on `db.school.get("school")`:** `App.tsx:85`, `Layout.tsx:116`, `AdminDashboard.tsx:32`, `ClassRoster.tsx:239`, `DailyAttendance.tsx:16`, `FLNCommandCenter.tsx:95`, `FLNRubricEntry.tsx:133`, `MtrTracking.tsx:175`, `ReportCard.tsx:1209`, `Settings.tsx:74`, `Signup.tsx:39`, `SkillGapHeatmap.tsx:72`, `backup.ts:38`, `importCsv.ts:173`, `importJson.ts:214` (only `Dashboard.tsx:74-75` tries `schoolId` first).
  2. **Unscoped `toArray()` / `orderBy()` / `count()` / `get()` reads:** `CommandPalette.tsx:33` (`db.students.toArray()`), `AdminDashboard.tsx:31,33,34` (`db.users.toArray()`, `db.students.toArray()`, `db.classes.toArray()`), `AttendanceTrendWidget.tsx:34` (`db.attendance.toArray()`), `AttendanceWidget.tsx:79,83` (`[classId+date]`, `classId`), `SkillGapHeatmapSection.tsx:77` (`db.attendance.toArray()`), `ClassRoster.tsx:173,241,334,400,408` (`db.classes`, `db.attendance`, `db.students.get`), `ReportCard.tsx:1155`, `MtrTracking.tsx:135`, `Import.tsx:124-127,388,430`, `Settings.tsx:68-71`, `backup.ts:39-44`, `importCsv.ts:174-176,445-446`, `importDiff.ts:19`, `importJson.ts:215-216`.
  3. **Global `.clear()` calls destroy all tenants:** `applyBackup` (`backup.ts:329-339`), `applyImport` (`importXlsx.ts:446-449`), `seedDemoData` (`seedReal.ts:77-78`), and `Settings.saveScale` (`Settings.tsx:116`) call `.clear()` on whole tables.
  4. **Non-tenant-prefixed Primary Keys:** `students.id = "${classId}_${roll}"`, `classes.id = 1..5`, `gradingScale` PK = `minPercent`, `mtrRecords.id = "${classId}_${roll}_${phase}"`, `flnPhases.id = "${classId}_${roll}_${phase}_${subject}"`, `attendance.id = "${studentId}_${date}"`. Two schools in one IndexedDB cannot coexist without PK collision.
  5. **Hardcoded `SCHOOL_ID = "school"` on writes:** `signUpLocal` (`localAuth.ts:571`), `MtrTracking` (`MtrTracking.tsx:62,238`), `Import.handleManualSave` (`Import.tsx:436`), `stampSchoolId` (`schoolScope.ts:27`).

---

## 5. Top 15 Violations Ranked by Blast Radius

| Rank | Blast Radius | Violation | Evidence |
|---:|---|---|---|
| **1** | Critical / Full Data Loss & Unauthorized Mutation | **Zero authorization on destructive & write paths:** `viewer` role can execute `manualFactoryReset()`, `applyBackup()`, `applyImport()`, `seedDemoData()`, modify settings, and edit/delete all academic data. | `factoryReset.ts:141`, `backup.ts:157`, `importXlsx.ts:405`, `seedReal.ts:41`, `marksEntry.ts`, `attendance.ts`, `ProtectedRoute.tsx:35-38` |
| **2** | Critical / Privilege Escalation & Tenant Fallback | **`AuthContext` timeout fallback fabricates `"teacher"` role + `"school"` tenant** after 4s, elevating `"viewer"` (or stale/unapproved sessions) to `"teacher"` and locking `"admin"` out of `/app/admin`. | `src/contexts/AuthContext.tsx:149-172` |
| **3** | Critical / Cross-Tenant Wipe & PK Collision | **Global `.clear()` + unscoped primary keys (`minPercent`, `1..5`, `${classId}_${roll}`)** wipe all schools on restore/import/scale-save and make multi-school IndexedDB impossible. | `backup.ts:329-340`, `importXlsx.ts:446-449`, `Settings.tsx:116`, `seedReal.ts:77-78`, `schema.ts:127-160` |
| **4** | High / Admin Lockout & Cross-Tenant User Tampering | **User management lacks service-layer authz, `schoolId` filtering, and last-admin demotion protection:** `AdminDashboard` reads all users globally and can demote the sole admin; `approveUserLocal`/`rejectUserLocal` have no caller role check. | `AdminDashboard.tsx:31,82-133`, `localAuth.ts:520-542` |
| **5** | High / Partial Write Corruption & Lost Edits | **Non-transactional bulk loops & row writes:** `copyFromPreviousTerm` and `fillAbsentAsBlank` in 3 pages execute N sequential `put`s outside transactions; `ClassRoster.saveRowEdits` reads+writes without a transaction. | `ClassRoster.tsx:587-804`, `DataEntryConsole.tsx:390-491`, `FLNRubricEntry.tsx:492-596` |
| **6** | High / Silent Data Loss on Low-End Devices | **Fire-and-forget `void` writes and swallowed errors in `Settings.tsx`:** failed Dexie puts (quota exceeded, blocked DB) are silently ignored; secondary `db.school.put` uses `.catch(() => {})`; `saveClasses` skips validation. | `src/pages/Settings.tsx:80-88,113-120,198-201` |
| **7** | High / Orphaned Child Records | **Duplicated student save in `Import.tsx` omits `flnPhases` & `attendance` cascade** on roll/class change (unlike `ClassRoster.handleSave`), silently orphaning FLN and attendance records. | `src/pages/Import.tsx:454-473` vs `src/pages/ClassRoster.tsx:441-493` |
| **8** | High / Architectural Lock-in | **23 UI/entry files directly couple to Dexie (`db`):** impossible to introduce repositories, RBAC enforcement, outbox queueing, or Supabase sync without modifying 15 pages, 6 components, `App.tsx`, and `main.tsx`. | Section 1.1 (`src/pages/*`, `src/components/*`, `src/App.tsx`, `src/main.tsx`) |
| **9** | Medium-High / Unsynced & Unscoped Component Write | **Presentational widget mutates DB directly:** `AttendanceTrendWidget` updates `db.students` directly without transaction, role check, `schoolId` check, or audit log, diverging from `db.attendance` logs. | `src/components/AttendanceTrendWidget.tsx:77-99` |
| **10** | Medium-High / Missing Undo Safety | **Silent snapshot skip (`>4MB`) & split transactions on restore/import/delete:** `captureSnapshot` returns without error if >4MB and runs outside the destructive transaction. | `src/db/snapshots.ts:11-16,32-37`, `src/lib/importXlsx.ts:438-455`, `ClassRoster.tsx:516-529` |
| **11** | Medium / Documentation-to-Code Drift (False Guarantees) | **Dead concurrency & conflict primitives:** `withDatabaseLock`, `notifyCrossTabMutation`, `subscribeCrossTabSync`, and `ConflictResolverDialog` have 0 production callers despite docs/ADR-0005 claiming they guard multi-tab writes. | `src/lib/persistence.ts:130-187`, `src/components/ConflictResolverDialog.tsx`, `docs/SYNC.md`, `docs/adr/0005` |
| **12** | Medium / Auth Store Consistency & Plaintext Fallback | **`localAuth.ts` non-atomic mutations & `localStorage` fallback:** `approveUserLocal` and `changePassword` lack transactions; `signUpLocal` catch fallback breaks school+user atomicity and persists user records (including roles) to `localStorage`. | `src/lib/localAuth.ts:438-542,624-632` |
| **13** | Medium / Unscoped Reads & Hardcoded `"school"` | **15+ files hardcode `db.school.get("school")` or run unscoped `.toArray()`/`.get()`** instead of reading `schoolId` from auth context, causing tenant leakage or empty views if `schoolId !== "school"`. | `App.tsx:85`, `Layout.tsx:116`, `CommandPalette.tsx:33`, `AttendanceWidget.tsx:79,83`, `ClassRoster.tsx:173,239,241` |
| **14** | Medium / Missing Boundary Validation | **Boundary inputs trusted without validation in core writers:** `saveFlnPhaseBatch` trusts `scoresPatch` without range check; `saveClassAttendance` skips status enum & student FK check; `MtrTracking.flushPendingMtr` skips enum & FK check. | `src/lib/marksEntry.ts:201`, `src/lib/attendance.ts:27`, `src/pages/MtrTracking.tsx:217` |
| **15** | Low-Medium / Dead Schema & Transitive Coupling | **Unused `db.localProfiles` store & domain->DB transitive coupling:** `localProfiles` has 0 callers after 4 migrations (v9–v12); pure `attendanceAnalytics` and `encryptedBackup` transitively import `db/schema`. | `src/db/schema.ts:60,164-303`, `src/lib/attendanceAnalytics.ts:2`, `src/lib/encryptedBackup.ts:6` |
