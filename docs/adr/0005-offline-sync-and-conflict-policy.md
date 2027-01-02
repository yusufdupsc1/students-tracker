# ADR 0005: Offline Sync, Multi-Tab Coordination, and Conflict Resolution Policy

- **Status:** Accepted
- **Date:** 2026-11-28
- **Supersedes / Extends:** [ADR 0001](0001-offline-first-data-architecture.md), [`docs/SYNC.md`](../SYNC.md)

## Context

`students-tracker` runs offline-first in the browser with Dexie/IndexedDB as the primary database. Three failure modes exist when multiple tabs, background autosave timers, or file imports touch the same school dataset:

1. **Stale-prop overwrite on autosave:** Passing React component state into a delayed save overwrites sibling fields edited concurrently by another panel or tab.
2. **Lost buffered keystrokes:** Navigating away, closing a tab, or switching class/subject/phase before a debounce timer fires drops unsaved entries.
3. **File import / merge collisions:** Importing `.xlsx`, `.csv`, `.json`, or encrypted backups overwrites existing student/class rows or creates conflicting roll assignments.

## Decision

1. **Transactional Read-Modify-Write Autosave:**
   - Every autosave mutation (`saveStudentTermMarks`, `saveFlnPhaseBatch`, `MtrTracking`, `FLNRubricEntry`) reads the authoritative DB row inside a Dexie `"rw"` transaction (`db.transaction("rw", ...)`) and merges only the dirty cells before `put`.
   - `useDebouncedCallback` exposes `flush()` and `cancel()`, and entry views flush pending writes on unmount, `visibilitychange`, `pagehide`, blur/Enter, and prior to any class/subject/phase/term switch.

2. **Cross-Tab Mutual Exclusion & Notification:**
   - Multi-table mutations serialize through Web Locks (`withDatabaseLock` in `src/lib/persistence.ts` with fallback when `navigator.locks` is unavailable) and broadcast events via `BroadcastChannel("bejkhonda-db-sync")`.
   - Theme changes in `DarkModeToggle` synchronize across tabs by listening to `storage` events for the `theme` key and applying `.dark` directly to `document.documentElement`.

3. **Snapshot-Backed Destructive Imports:**
   - `applyImport()` validates inputs via `importSchema`, previews deterministic diffs via `computeImportDiff` (`added` / `updated` / `unchanged` / `skipped`), captures an automatic Dexie pre-import snapshot (`captureSnapshot`), and commits inside a single Dexie transaction. Up to 5 recent snapshots are retained for instant rollback.

4. **Conflict Resolution Policy (Current & Future Sync):**
   - **Local imports / roll collisions:** Two-pass roll assignment preserves existing non-colliding IDs (`${classId}_${roll}`), while pre-import snapshots provide deterministic rollback.
   - **Interactive field conflicts:** When local and peer/remote values diverge, `ConflictResolverDialog` presents a 3-way accessible comparison (`local` vs `remote`) rather than silently dropping edits (silent LWW is prohibited for divergent user-attended marks).
   - **Future remote gateway contract:** Any future server sync layer must use stable entity IDs, per-record `updatedAt` timestamps, tombstones for cascaded deletes (`students` + `mtrRecords` + `flnPhases` + `attendance`), and queue unresolved conflicts to `ConflictResolverDialog`.

## Consequences

- Zero silent overwrite of sibling DB columns when editing marks, FLN rubrics, or MTR skills rapidly or switching scopes.
- Single-tab and multi-tab theme/data mutations remain consistent without needing a backend server.
- Future remote sync can be layered incrementally on top of IndexedDB without changing local UI workflows.
