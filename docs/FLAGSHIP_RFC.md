# FLAGSHIP RFC — Bejkhonda School Tracker → Offline-First PWA (Classes 1–5)

**Status:** Draft (Architect audit, pre-code)
**Author:** Kilo (Senior Staff Frontend/PWA Engineer)
**Repo:** yusufdupsc1/students-tracker
**Scope:** `src/db/schema.ts`, `src/types/index.ts`, `src/App.tsx`, `src/lib/*`, `src/pages/*`, `vite.config.ts`, `package.json`

---

## 1. Executive Summary

The app is a solid offline-first PWA (React 18 + Vite + Tailwind + Dexie/IndexedDB, Bengali UI, mobile-first). It already has: per-route ErrorBoundary + Suspense lazy loading, vendor chunk splitting (recharts/xlsx/qrcode/dexie), backup/restore with freshness nudges, IndexedDB quota monitoring, persistent storage, and FLN rubric + MTR tracking.

To become a flagship for primary schools in Bangladesh, three gaps must close before feature work:

1. **Type safety:** `LocalProfile` / `LocalAuthUser` live in `lib/localAuth.ts` but are not re-exported from `src/types/index.ts`, so every page casts `profile as any`. This drives the ~104 `@typescript-eslint/no-explicit-any` warnings.
2. **Schema correctness:** Dexie versions 3–4 made `schoolId` the *primary* key, collapsing multi-row tables to one row each (v5 partially repaired this; `seedDatabase` must detect + heal v3/v4-corrupted DBs).
3. **Teacher workflow:** marks entry, FLN rubric, roster edits, bulk A4 report-card printing, QR ID sheet printing, and Bengali numeral input (`০-৯ → 0-9`) need a normalizer + dedicated input component.

No code is edited in this audit.

---

## 2. Domain & Schema Gaps

### 2.1 Missing shared types (`src/types/index.ts`)

`LocalProfile` and `LocalAuthUser` are defined in `src/lib/localAuth.ts` and consumed by `AuthContext` + every page, but they are absent from `src/types/index.ts`. Result: ~30 `as any` casts in pages/components (Layout, Settings, Dashboard, ReportCard, DataEntryConsole, ClassRoster, StudentFormModal, etc.).

**Action:** Move (or re-export) `LocalProfile` and `LocalAuthUser` into `src/types/index.ts` and import from there everywhere. Delete the local `as any` casts.

### 2.2 Typed Student / School / LocalProfile

Current `Student` (types/index.ts:59) is mostly typed but `marks: Record<string, number | null>` and `termMarks` use string keys with no subject-name validation. Acceptable for now; tighten to `Record<string, number | null>` with a documented invariant (keys = active subject names).

`School` (types/index.ts:32) is well-shaped for Classes 1–5 (no Science/Arts/Commerce groups). Keep `academicYear`, `session`, `examTerms`, `termWeights`, `atRiskCutoff`, `onTrackCutoff`.

`LocalProfile` (in localAuth.ts) should carry: `id`, `fullName`, `role: "admin"|"teacher"|"viewer"`, `schoolId`, `school` (nested School or reference), `email`, `phone`. Add `avatarUrl?`, `defaultClassId?` for teacher workflow.

### 2.3 Dexie versioned upgrade plan (`src/db/schema.ts`)

Current state: versions 1–6. Versions 3–4 set `schoolId` as the *primary* key (first in index string), collapsing each table to a single row — seeding 106 students kept 1. Version 5 restored unique PKs with `schoolId` as secondary index; `seedDatabase` detects + heals v3/v4 corruption.

**Plan (no breaking renames; additive only):**

| Version | Change |
|---------|--------|
| 6 (shipped) | `flnPhases` store added (`id, schoolId, classId, studentId, phase, subject`). |
| 7 | Add `localProfiles` store: `++id, &email, schoolId`. Backfill profiles for existing `users`. |
| 8 | Add `reportCardPrints` / `qrIdPrints` audit store (optional P2): `++id, printedAt, type, count`. |
| Future | Never mutate a shipped `version(N).stores(...)` block. Always append a new version. All index strings keep the *business key* first, `schoolId` secondary. |

**Healing:** `seedDatabase` must detect a v3/v4-corrupted DB (e.g. `students.count() === 1` while seed expects >1, or `school.count()` wrong) and run the v5-equivalent remap: read the single collapsed row, reconstruct per-row data from seed, and re-put with correct composite keys.

### 2.4 Eliminate `@typescript-eslint/no-explicit-any` (~104 warnings)

Concentrated in:
- `src/pages/Settings.tsx`, `ReportCard.tsx`, `ClassRoster.tsx`, `Dashboard.tsx`, `DataEntryConsole.tsx`, `StudentSearch.tsx`, `MtrTracking.tsx`, `SkillGapHeatmap.tsx`, `FLNRubricEntry.tsx`, `Import.tsx`, `AdminDashboard.tsx`, `Login.tsx`, `Signup.tsx` — `(profile as any)?.school?.id`
- `src/components/Layout.tsx` — `(school as any)`, `(profile as any)`
- `src/components/StudentFormModal.tsx` — `(s as any).section/.group/...`
- `src/lib/importXlsx.ts:79` — `ws: any`
- `src/lib/importJson.ts` — `isImportResult(obj: any)`, `isBackup(obj: any)`, `let parsed: any`
- Tests (`*.test.*`) — acceptable to keep `as any` in tests only; reduce where possible.

**Rule change:** Keep `warn` (not `error`) so the build doesn't break, but add a per-file eslint-disable where unavoidable (xlsx sheet access). Target: 0 non-test `any` warnings in `src/lib` + `src/pages` + `src/components`.

---

## 3. Teacher Workflow Friction

### 3.1 Marks entry
`DataEntryConsole` builds per-class/per-term tasks; roster route (`/app/roster?classId=&term=`) is the entry surface. `ClassRoster.tsx` casts `profile as any` (line 58) and `term` as `any` (line 412).

**Fix:** Typed `schoolId` from `useAuth()`; typed `TermKey` for term switching; inline edit with `null` = blank (not 0), matching `calculations.ts` semantics.

### 3.2 FLN rubric entry
`FLNRubricEntry.tsx` casts `profile as any` (line 32) and `setPhase(p.id as any)` (line 334). Autosave with 800ms debounce exists. Phase/subject/class from URL params are loosely typed (`as SubjectTab`, `as FLNPhase`).

**Fix:** Typed URL param parsing with a `parseFLNParams` helper returning a validated `{classId, subject, phase}` or navigation to error state. Remove `as any`.

### 3.3 Roster edits
`StudentFormModal.tsx` casts `(s as any).section/.group/gender/dob/phone/bloodGroup/religion/address` (lines 70–77). The `Student` type already has these fields; the cast is pure noise.

**Fix:** Type the modal's `student: Student` prop and read fields directly.

### 3.4 Bulk A4 report card printing
`ReportCard.tsx` is ~1100+ lines, casts `profile as any` (936), `term as any` (1089), `(selected as any).phone/.guardianPhone` (1107). It renders one card per student; no "print all classes → one PDF" flow confirmed.

**Fix:** Add a "Print whole class / whole school (A4)" action that renders all cards in a `@media print` container with `break-inside: avoid` per card, then `window.print()`. Keep it client-side (no server). Add print preview mode.

### 3.5 QR ID sheet printing
`QrIds.tsx` exists (uses `qrcode` chunk). Verify it supports sheet layout (multiple IDs per A4 page) and `page-break` control.

### 3.6 Bengali numeral input (`০-৯ → 0-9`)
No input normalizer found. Teachers type Bengali digits on mobile; `Number("৫")` → `NaN`.

**Fix:** Add `src/lib/bnNumerals.ts`:
- `bnToEn(str: string): string` — maps `০১২৩৪৫৬৭৮৯ → 0123456789` (and common Arabic-Indic variants).
- `enToBn(str: string): string` — reverse for display.
- `<BnNumberInput />` component: accepts Bengali digits on input, stores/validates as Arabic digits, displays Bengali.

Wire into marks entry, roll number, phone, and any numeric input.

---

## 4. Performance & Bundle Budget (2GB RAM Android, 3G)

### 4.1 Bundle splitting (already decent)
`vite.config.ts` `manualChunks` splits `recharts`, `xlsx`, `qrcode`, `dexie`, `vendor`. `importXlsx.ts` and `importJson.ts` dynamically `import("xlsx")` — good, xlsx is not in the critical path.

**Risk:** `xlsx` ^0.18.5 is large (~300–500 KB minified) and has known Prototype Pollution (GHSA-4r6h) + ReDoS. It's lazy-loaded behind the Import page and scrubbed in `parseWorkbook`. Keep lazy; add a 10MB file-size cap + MIME check before `XLSX.read`.

### 4.2 recharts
Heavy; only used on dashboard/skill-gap. Already its own chunk. Confirm it's not imported in Layout/App. Lazy page loading already defers it.

### 4.3 seed.json / seed-from-xlsx.mjs
`predev`/`prebuild` run `node scripts/seed-from-xlsx.mjs`. Verify `seed.json` isn't bundled into the client (it shouldn't be — it's a Node seed script). If a `seed.json` is imported client-side, remove it; seed only during build/dev.

### 4.4 Font loading
`vite-plugin-pwa` `includeAssets: ['icons/*', 'fonts/*', ...]` and workbox `globPatterns` include `woff2/woff/ttf`. Fonts are cached by the SW — good for offline. Verify fonts use `font-display: swap` and are subsetted (Bengali glyphs only). Avoid loading unused weights.

### 4.4 Budget targets
- Initial JS (gzip): < 120 KB
- Route chunks: lazy, < 60 KB each
- xlsx/recharts: loaded on demand only
- Time to interactive on 3G/2GB RAM: < 8 s cold, < 3 s warm (SW cached)

**Action:** Add `npm run build` bundle-size CI check (rollup `manualChunks` + `vite build --sourcemap` off) and a `bundlesize`/build-watch threshold.

---

## 5. Reliability & Observability

### 5.1 React Error Boundaries per route
Already done: `App.tsx` `lazyPage()` wraps every lazy route in `<ErrorBoundary><Suspense fallback={<PageLoader />}>`. Top-level `<ErrorBoundary>` wraps `Routes`. `NotFound` handles `*`. 

**Gap:** `ErrorBoundary` should log to console + offer a "Retry / Reset app" action that clears stale session and reloads. Add a `resetErrorBoundary` callback.

### 5.2 IndexedDB quota monitoring
`src/lib/persistence.ts` has `storageStatus()`, `checkIndexedDBHealth()`, `getStorageWarning()` (usage > 90% / > 80% / not persisted). `src/lib/backup.ts` has `getBackupFreshness()` (needsBackup after 7 days).

**Gap:** These exist but aren't wired into a UI nudge surface. Add a Settings "Storage & Backup" card showing usage %, persisted flag, last backup, days ago, and a "Download backup now" CTA. Auto-nudge (toast) when `needsBackup` and app is idle.

### 5.3 Backup freshness nudges
Exists in `backup.ts`; `recordLastBackupTime()` called on `downloadBackup()`. Connect to Settings UI + a home-screen nudge. Target: backup at least once per 7 days.

### 5.4 Offline sync / transfer UX
This is a single-school, no-backend, fully local app. "Sync" = backup file export/import (JSON) and XLSX import/export. No multi-device sync.

**UX to add:**
- "Transfer school data to another device": export JSON backup → share file → import on target device (`applyBackup`).
- "Import from Excel": existing `importXlsx` + `applyImport` (preserves MTR records).
- Show import result: students imported, issues/warnings (missing roll), school applied.
- Confirm destructive overwrite with a modal (import/replace wipes school/classes/students).

**Not in scope:** real-time multi-device sync, cloud backend, accounts beyond local lite auth.

---

## 6. Prioritized Roadmap

### P0 — Reliability & Types (do first, unblock everything)
- [ ] Re-export `LocalProfile` + `LocalAuthUser` from `src/types/index.ts`; import everywhere; remove `as any` casts in pages/components (Settings, ReportCard, ClassRoster, Dashboard, DataEntryConsole, StudentSearch, MtrTracking, SkillGapHeatmap, FLNRubricEntry, Import, AdminDashboard, Login, Signup, Layout, StudentFormModal).
- [ ] Fix remaining non-test `no-explicit-any` warnings; target 0 in `src/lib`, `src/pages`, `src/components`.
- [ ] Dexie v3/v4 corruption detection + healing in `seedDatabase` (students.count() check + remap).
- [ ] Add `localProfiles` store (version 7) with `&email` unique index.
- [ ] `npm run typecheck` clean; `npm run lint:eslint` clean on `src/lib` + `src/pages` + `src/components`.

### P1 — Teacher Productivity
- [ ] Bengali numeral normalizer (`bnToEn`/`enToBn`) + `<BnNumberInput />`; wire into marks, roll, phone inputs.
- [ ] Typed FLN URL params; remove `as any` in `FLNRubricEntry`, `MtrTracking`, `SkillGapHeatmap`.
- [ ] Typed roster `schoolId` + `TermKey`; remove `as any` in `ClassRoster`, `DataEntryConsole`.
- [ ] Bulk A4 report-card print (all students, `break-inside: avoid`, `window.print`).
- [ ] QR ID sheet layout (multiple per A4, page-break control) in `QrIds`.
- [ ] `npm run test` green; coverage threshold 80% on `src/lib` + `src/contexts`.

### P2 — Flagship Polish / Print / A11y
- [ ] Settings "Storage & Backup" card with usage %, persisted flag, last backup, days ago, download CTA.
- [ ] Auto toast nudge when backup stale (≥7 days) and storage >80%.
- [ ] ErrorBoundary retry/reset action.
- [ ] Export/import JSON backup transfer flow with destructive-overwrite confirmation.
- [ ] XLSX file-size cap (10MB) + MIME check before parse.
- [ ] Playwright e2e + axe a11y + Lighthouse CI (GitHub Actions only).
- [ ] Print-parity e2e spec.

### P3 — CI/CD Release Gates
- [ ] `npm run verify` (typecheck + test + build) on every PR.
- [ ] `npm run qc` (lint + test + build + e2e) on `main` / release.
- [ ] Bundle-size threshold in CI.
- [ ] Release tag → GitHub Release with PWA build assets.

---

## 7. Open Questions (for implementation phase)

1. Should `School` remain a single row keyed `'school'` (current lite mode) or become multi-school with `schoolId` PK? The v3–4 incident suggests keeping single-row `'school'` for now; multi-school is a later P2/P3.
2. Confirm `seed.json` is not client-bundled; if it is, move seed to build-time only.
3. Confirm `qrcode` chunk is actually split and not inlined in initial load.
4. Desired default `termWeights` and `atRiskCutoff`/`onTrackCutoff` values for the Bangladesh primary context (currently defaults 34/33/33 and 40/70).

---

**Next step:** Implementation begins with P0 type-safety + Dexie healing. No code changed in this audit.
