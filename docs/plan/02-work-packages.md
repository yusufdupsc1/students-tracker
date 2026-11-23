# Production Hardening Work Packages & Plan (02-work-packages.md)

**Generated:** 2026-11-23  
**Status:** PENDING APPROVAL  
**Squad Model:** 5-Member Team (M1–M5)  

---

## 1. Milestone Roadmap

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Milestone M-A: "Stabilize" (P0/P1 Correctness & Security)               │
│ • Web Locks multi-tab concurrency guard                                │
│ • Local auth PBKDF2 migration & prototype pollution hardening          │
│ • PWA service worker SKIP_WAITING reload binding                       │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────┐
│ Milestone M-B: "Verify" (Test Coverage & CI Gates)                      │
│ • Test flake elimination in FLNRubricEntry                             │
│ • Multi-tab concurrency test suite                                     │
│ • React Router v7 future flags configuration                           │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────┐
│ Milestone M-C: "Release" (Polish, Architecture & Runbooks)              │
│ • Comprehensive Architecture, Sync, and Security documentation          │
│ • Production runbooks and incident response checklists                 │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Work Packages by Team Member

### M1: Tech Lead / Architect
- **Task ID**: `WP-M1-01`
- **Title**: Multi-Tab Concurrency Guard & Storage Coordination
- **Files Touched**: `src/lib/persistence.ts`, `src/db/schema.ts`
- **Acceptance Criteria**: Wrap destructive multi-table mutations in `navigator.locks.request` (with safe fallback for unsupported environments). Broadcast mutations across tabs via `BroadcastChannel("bejkhonda-db-sync")`.
- **Test Plan**: Unit tests simulating concurrent tab locks and BroadcastChannel messaging.
- **Risk**: Low (graceful fallback to standard transaction if Web Locks API unavailable).
- **Estimate**: Medium (M)

- **Task ID**: `WP-M1-02`
- **Title**: Core Architecture & Sync Documentation
- **Files Touched**: `docs/ARCHITECTURE.md`, `docs/SYNC.md`
- **Acceptance Criteria**: Document offline-first IndexedDB architecture, data flow, encrypted backup format, and future server-sync protocol.
- **Test Plan**: Technical review by team members.
- **Risk**: None.
- **Estimate**: Small (S)

---

### M2: Frontend & PWA Specialist
- **Task ID**: `WP-M2-01`
- **Title**: Service Worker Seamless Update & Activation
- **Files Touched**: `src/App.tsx`, `src/components/Toast.tsx`
- **Acceptance Criteria**: When a new service worker is detected (`onNeedRefresh`), user clicking "আপডেট করুন" triggers `skipWaiting()` and automatic page reload.
- **Test Plan**: Mock `navigator.serviceWorker` in test suite; verify message dispatch.
- **Risk**: Low.
- **Estimate**: Small (S)

- **Task ID**: `WP-M2-02`
- **Title**: React Router v7 Future Flags & Navigation Hygiene
- **Files Touched**: `src/main.tsx`
- **Acceptance Criteria**: Configure `future={{ v7_startTransition: true, v7_relativeSplatPath: true }}` on router to eliminate deprecation warnings.
- **Test Plan**: Verify console output in dev and tests has 0 router warnings.
- **Risk**: Low.
- **Estimate**: Small (S)

---

### M3: Data & Sync Specialist
- **Task ID**: `WP-M3-01`
- **Title**: Upgrade Local Auth Password Hashing to PBKDF2
- **Files Touched**: `src/lib/localAuth.ts`, `src/lib/authFlow.test.ts`
- **Acceptance Criteria**: Use WebCrypto PBKDF2 (100,000 iterations, SHA-256) for local credential hashing, matching `encryptedBackup.ts`. Provide backward-compatible verification for legacy hashes.
- **Test Plan**: Comprehensive roundtrip tests verifying existing accounts authenticate and upgrade transparently.
- **Risk**: Medium (must never lock out existing teachers).
- **Estimate**: Medium (M)

---

### M4: QA / SDET Specialist
- **Task ID**: `WP-M4-01`
- **Title**: FLNRubricEntry Test Hardening & Async Timing Fix
- **Files Touched**: `src/pages/FLNRubricEntry.test.tsx`
- **Acceptance Criteria**: Increase `waitFor` timeout from 1000ms to 3000ms on heavy DOM re-render assertions; eliminate flakiness under high CPU load.
- **Test Plan**: Run `npm run test:coverage` 5 consecutive times with 0 failures.
- **Risk**: None.
- **Estimate**: Small (S)

- **Task ID**: `WP-M4-02`
- **Title**: Multi-Tab Concurrency Unit Test Suite
- **Files Touched**: `src/lib/persistence.test.ts`
- **Acceptance Criteria**: Test concurrent lock acquisition, timeout handling, and cross-tab event notification.
- **Test Plan**: Vitest automated integration tests with mocked `navigator.locks`.
- **Risk**: Low.
- **Estimate**: Medium (M)

---

### M5: DevOps & Security Specialist
- **Task ID**: `WP-M5-01`
- **Title**: Dependency Audit Review & Prototype Pollution Enforcement
- **Files Touched**: `docs/SECURITY.md`, `src/lib/importCsv.ts`, `src/lib/backup.ts`
- **Acceptance Criteria**: Document audit findings and exceptions (SheetJS prototype pollution mitigated via `cleanObject` / `Object.create(null)` sanitization). Verify CSP and security headers.
- **Test Plan**: Run `npm run lint` and security tests.
- **Risk**: Low.
- **Estimate**: Medium (M)

- **Task ID**: `WP-M5-02`
- **Title**: Operational Runbook & Release Checklist
- **Files Touched**: `docs/RUNBOOK.md`
- **Acceptance Criteria**: Create step-by-step incident response, data recovery drills, and release verification checklists.
- **Test Plan**: Review runbook steps against release gate.
- **Risk**: None.
- **Estimate**: Small (S)

---

## 3. Merge & Execution Order

1. **Sprint 1 (M-A: Stabilize)**:
   - `WP-M4-01` (Fix test timing in `FLNRubricEntry.test.tsx` to ensure rock-solid test baseline)
   - `WP-M3-01` (PBKDF2 auth upgrade with legacy backward-compatibility)
   - `WP-M1-01` (Web Locks & multi-tab coordination in `persistence.ts`)
   - `WP-M2-01` (PWA SW reload binding in `App.tsx`)
   - `WP-M2-02` (React Router v7 future flags)

2. **Sprint 2 (M-B: Verify)**:
   - `WP-M4-02` (Multi-tab concurrency unit tests)
   - Full test run (`npm run lint && npm run verify`)

3. **Sprint 3 (M-C: Release & Docs)**:
   - `WP-M1-02`, `WP-M5-01`, `WP-M5-02` (Documentation, Security, Runbooks)
