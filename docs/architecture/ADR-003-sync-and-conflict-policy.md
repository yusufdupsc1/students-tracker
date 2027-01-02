# ADR-003: Offline Sync, Outbox Queue & Conflict Resolution Policy

- **Status:** Proposed
- **Date:** 2026-11-29
- **Context Audit:** [`AUDIT.md`](AUDIT.md) (Sections 2, 3, 5)
- **Supersedes / Extends:** [`docs/adr/0005`](../adr/0005-offline-sync-and-conflict-policy.md), [`docs/SYNC.md`](../SYNC.md)

---

## Context

`AUDIT.md` established that:
1. **Remote Dexie -> Supabase sync does not exist** (no Supabase client, no outbox table, no ordering, no retry/backoff, no sync dedupe, no tombstones).
2. **`docs/SYNC.md` and `docs/adr/0005` are out of sync with reality:** `withDatabaseLock`, `notifyCrossTabMutation`, `subscribeCrossTabSync` (`src/lib/persistence.ts`), and `ConflictResolverDialog` (`src/components/ConflictResolverDialog.tsx`) have **0 production callers**.
3. **Only 4 of 11 Dexie tables track `updatedAt`**, and `students`, `mtrRecords`, `classes`, `school`, and `gradingScale` lack `updatedAt` and soft-delete tombstones (`deletedAt`), making deterministic sync impossible without schema additions.

Teachers on low-end Android devices operate offline for days at a time and reconnect over flaky 2G/3G networks, sometimes across multiple tabs or multiple teachers' devices for the same school.

---

## Decision

Keep **local IndexedDB (Dexie) as the immediate read/write source of truth** (per ADR-0001) and introduce an **atomic Transactional Outbox + Pull-Delta Sync Engine** for Supabase when remote sync is enabled:

### 1. Local Schema Additions (New Dexie Version + `upgrade()`)

When implementing sync, add a new versioned Dexie migration (never modifying shipped v1–v13) adding:
- `_syncOutbox`: `++seq, &mutationId, schoolId, entityType, entityId, status, nextRetryAt, createdAt`
  - `status`: `"pending" | "in_flight" | "failed_permanent" | "acked"`
  - `attempts`: integer retry count
  - `baseVersion`: server `updatedAt` / `version` observed locally when the edit was made
  - `payload`: minimal field patch (not full-row blob, minimizing conflict surface)
- `_syncCursors`: `key` (`"${schoolId}:${tableName}"` -> `lastPulledAt` / `lastServerSeq`)
- Common sync metadata fields on synced domain tables (`school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `flnPhases`, `attendance`):
  - `updatedAt: string` (ISO-8601 UTC)
  - `updatedBy: string` (`userId`)
  - `version: number` (monotonic server revision)
  - `deletedAt?: string | null` (tombstone for cascaded deletes)
- `_conflicts`: unresolved field-level conflicts surfaced to `ConflictResolverDialog`.

### 2. Transactional Outbox Enqueue (Atomic & Idempotent)

- **Every repository write** inside a service use-case runs inside `db.transaction("rw", [..., db._syncOutbox], ...)` under `withDatabaseLock("bejkhonda-db-mutation", ...)`.
- Inside the same transaction:
  1. Apply the local domain write + stamp `updatedAt`, `updatedBy`, `schoolId`.
  2. Compute a deterministic `mutationId` (UUIDv4 stored on the outbox row) and **coalesce** un-dispatched (`status === "pending"`) patches targeting the same `(schoolId, entityType, entityId)` where safe (e.g., merging mark/skill cell patches), preserving causal `seq` order.
  3. After commit, emit `notifyCrossTabMutation(entityType, { schoolId, entityId })` so other tabs refresh non-Dexie state and trigger outbox drain if online.

### 3. Ordering, Retries & Deduplication (Push Worker)

- **Leader / Lock:** Acquire `navigator.locks.request("bejkhonda-sync-worker", { ifAvailable: true }, ...)` so only one tab pushes at a time.
- **Ordering:** Drain `_syncOutbox` in strictly ascending `seq` order per `schoolId` (FIFO causal order; e.g., student creation/roll-change precedes marks/attendance mutations for that student).
- **Idempotency / Deduplication:** Every Supabase RPC / Edge Function / upsert sends `mutationId`. Server stores processed `mutationId`s in an idempotency table (scoped by `schoolId`, TTL/retention window) so network retries after lost ACKs never double-apply or duplicate rows.
- **Retry & Backoff:**
  - Transient errors (`offline`, `5xx`, timeout, `429`): exponential backoff with jitter (`min(30m, 2s * 2^attempts)`), persisted in `nextRetryAt` so reloads resume cleanly.
  - Auth errors (`401`/`403`): pause sync worker and surface re-auth prompt; do **not** drop outbox items.
  - Validation / permanent schema errors (`400`/`422`): mark `failed_permanent` with typed error detail and surface to the user (never silently discard).

### 4. Conflict Resolution Policy (Field-Level Merge + User-Attended UI)

- **Disjoint fields (Auto-Merge):** Because marks (`marks`, `termMarks.term1/2/3`), FLN skills (`scores[skillKey]`), and MTR skills (`banglaReading`, `mathFourRules`, `englishReading`) are independent cells, server/sync merges **at cell/field granularity** when two teachers edit different subjects or skills of the same student.
- **Same-cell divergence:**
  - **Academic marks, FLN scores, MTR skills, attendance status:** **Never silently overwrite** with blind Last-Write-Wins (LWW). If `baseVersion !== serverRow.version` AND the same cell was modified remotely to a different value, record a conflict in `_conflicts` and surface `ConflictResolverDialog` (`local` vs `remote` with author + timestamp).
  - **Low-risk metadata / settings (`School` profile text):** LWW by server timestamp (`updatedAt`) only for `admin`-authorized writes, logged in audit trail.
- **Deletes vs Edits:** Cascaded deletes (`ClassRoster.handleDelete`) emit tombstones (`deletedAt`) for `student` + child `mtrRecords`, `flnPhases`, `attendance`. Delete wins over stale non-admin edits unless resurrected via conflict resolution.
- **Bulk Import / Backup Restore:** Treated as an explicit admin batch checkpoint (`captureSnapshot` before commit; push as versioned batch or force-resync under admin confirmation).

### 5. Observability & UI Wiring

- Wire `OfflineBanner` props (`pendingOutboxCount` from live `_syncOutbox` count + `onRetrySync` calling the sync worker).
- Surface `failed_permanent` and `_conflicts` badges in `Layout` so teachers always know whether local edits are pending upload, conflicted, or synced.

---

## Consequences

- **Positive:** Zero lost teacher edits on flaky rural connections, single-tab sync leadership, deterministic idempotent retries, and genuine enforcement of the policy previously only described in `docs/adr/0005`.
- **Negative:** Increases IndexedDB storage slightly (outbox + `updatedAt`/`version` metadata) and requires a Supabase backend/RLS contract implementing `mutationId` idempotency and field-level merge before enabling remote sync. Until remote sync is enabled, wiring `withDatabaseLock`, `notifyCrossTabMutation`, and `subscribeCrossTabSync` closes the multi-tab gap locally.
