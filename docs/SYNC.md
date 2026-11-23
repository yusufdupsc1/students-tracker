# Synchronization & Data Coordination Protocol (SYNC.md)

**Document Version:** 1.3.1  
**Scope:** Offline-First Data Coordination, Multi-Tab Sync, and Future Remote Gateways  

---

## 1. Offline-First Operating Model

Students Tracker operates on an **in-browser single source of truth** model:
1. Every write (marks, students, settings, FLN competencies) is immediately committed to local IndexedDB via atomic `db.transaction('rw', ...)`.
2. The user experience is 100% functional without internet connectivity.
3. Network availability never blocks reading, editing, calculating, or printing records.

---

## 2. Multi-Tab Coordination Protocol

To prevent race conditions when multiple browser tabs or windows are open simultaneously:

### 2.1 Mutual Exclusion (`withDatabaseLock`)
Destructive or multi-table updates acquire an asynchronous lock via the Web Locks API:
```typescript
await withDatabaseLock("bejkhonda-db-mutation", async () => {
  await db.transaction("rw", [db.students, db.mtrRecords], async () => {
    // atomic mutation
  });
});
```
*Fallback:* If `navigator.locks` is unavailable (e.g. non-secure context or older browser), the operation executes directly within the Dexie transaction.

### 2.2 Reactive Tab Notification (`BroadcastChannel`)
When a tab commits a mutation, it posts an event to `bejkhonda-db-sync`:
```typescript
notifyCrossTabMutation("student-updated", { id, classId });
```
Other open tabs receive the notification and refresh their reactive queries (`useLiveQuery`).

---

## 3. Data Exchange & Migration Protocols

Data exchange across devices is handled by three secure file-based mechanisms:

```
┌────────────────────────────────────────────────────────┐
│                   Data Transfer Vectors                │
├────────────────────────────────────────────────────────┤
│ 1. Encrypted Backup (.enc.json)                        │
│    • PBKDF2 (100,000 iterations) + AES-GCM 256-bit     │
│    • Format version 2 with integrity metadata          │
│                                                        │
│ 2. Canonical Spreadsheet (.xlsx)                       │
│    • Bulk school roster ingestion (up to 200 rows/cls) │
│    • Prototype pollution scrubbing on sheet parsing    │
│                                                        │
│ 3. Snapshot Undo Engine (Internal IndexedDB)           │
│    • Auto-captures DB snapshot before destructive ops  │
│    • Keeps last 5 snapshots for 1-click instant undo  │
└────────────────────────────────────────────────────────┘
```

---

## 4. Conflict Resolution Strategy (LWW vs User-Attended)

- **Local Multi-Tab:** Serialized via Web Locks; atomic transactions prevent partial writes.
- **File Restoration:** Replace-with-Snapshot: Loading an Excel sheet or backup file creates an automatic pre-import snapshot, allowing instant rollback in case of an accidental overwrite.
- **Future Remote Sync Architecture:** If background cloud sync is connected:
  - Client-generated UUIDs (`generateId()`).
  - Server-authoritative logical timestamps (`updated_at` / Lamport timestamp).
  - Tombstone tracking for soft deletes (`deleted_at IS NOT NULL`).
