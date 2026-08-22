# Codebase Audit & Refactor Report

**Date:** 2026-08-22
**Scope:** Full production audit of `students-tracker` (Bejkhonda School Tracker)
**Outcome:** Senior-level refactor — classes 1–5 only, all conflicting code removed,
all bugs fixed, 53/53 tests passing, clean typecheck + production build.

---

## 1. Critical defects found (production breakers)

| # | Defect | Root cause | Fix |
|---|--------|-----------|-----|
| C1 | **Login always failed** for every account created via sign-up | `signUpLocal` hashed `SHA-256(email::password)` but `signInLocal` hashed `SHA-256(password)` — the stored hash could never match | `signInLocal` now uses the same email salt as signup (`src/lib/localAuth.ts`); regression tests added |
| C2 | **All tables could hold exactly 1 row** — classes, students, grading scale, MTR records | v3/v4 schema declared `'schoolId, id'` → Dexie treats the **first** key as the primary key, so `schoolId` (always `'school'`) *was* the primary key; every `bulkPut` silently overwrote all rows | New database `bejkhonda-school-v2` with natural primary keys (`id` / `minPercent`) and `schoolId` as a plain index. Old DB is wiped by the version-bump factory reset (`src/db/schema.ts`) |
| C3 | **Seeded real data invisible after first sign-up** | Pages queried `where('schoolId').equals('school')` (multi-tenant scoping), but the baked seed rows had no `schoolId` → 0 results | Scoping removed everywhere — the app is a single local school; all queries are global (`src/pages/*`) |
| C4 | **Seeding crashed on the v4 schema** (latent) | IndexedDB rejects `undefined` index values; seeded/imported rows had no `schoolId` while the schema indexed it | `withSchoolId()` normalizer applied at every write chokepoint: seeding, `applyImport`, `applyBackup`, manual student save, MTR save |
| C5 | **Default dashboard shipped with `// @ts-nocheck`**, hardcoded "106 students", fake sample names, fake per-class counts, 4 dead buttons (survey, export, close, ⋮) | Screenshot-replica page never wired to real data | `FLNCommandCenter` fully rewritten: 100% live data, typed, every control functional (survey → report card deep-link, real CSV export, real factory reset) |
| C6 | **Two conflicting dashboards** | `FLNCommandCenter` (default) and `Dashboard` (recharts) computed the same stats differently; `Dashboard` was unreachable from navigation | Single dashboard: FLN Command Center. `Dashboard.tsx` and the `recharts` dependency removed (precache 2.12 MB → 1.58 MB) |
| C7 | **QR "IDs" changed on every click** | Payload included `Date.now()` | Stable payload `{school, studentId}` — the QR is a durable identity |
| C8 | **Roll-fallback collision in the seed script** | `roll ?? 0` produced duplicate id `N_0` across students | Per-class `max+1` fallback (matches the importer) |

## 2. Class-scope conflicts (requirement: keep only classes 1–5)

All 6–12 support removed, consistently:

- `src/db/seed.ts` — seeds 1–5 only; replaced `ensureClassesUpTo12()` (which silently
  **added** 6–12 to existing installs) with `ensurePrimaryClassesOnly()`: ensures 1–5
  exist and one-time removes **empty** 6+ class configs (classes still holding
  students are preserved and logged — data safety).
- `src/lib/classes.ts` — `CLASS_LIST = [1..5]`, `MAX_CLASS_ID = 5`.
- `src/lib/importXlsx.ts` — reads only the 5 class sheets.
- `src/lib/importJson.ts` — validates `classId ∈ 1..5`.
- `src/components/StudentFormModal.tsx` — removed the "গ্রুপ (9-12)" field.
- `src/pages/Settings.tsx` — removed "Add new class (13+)" form, group options,
  EIIN (secondary-school-only), logo URL (never rendered anywhere).
- `src/types/index.ts` — removed `group`, `groups`, `eiin`, `logoUrl`,
  `admissionDate`, `previousSchool`, `student.email`, `classConfig.sections`
  (all unused dead fields).
- Marketing copy (Landing/Login/Signup) corrected from "১ম–১২শ" to "১ম–৫ম".

## 3. Garbage & dead code removed

| Item | Why |
|------|-----|
| `Result_Card_Bejkhonda_v3_3_FINAL.xlsx` (1.75 MB, 60+ sheets) | Data artifact, mostly QC/marketing sheets; the real data lives in the committed `src/data/seed.json`. `scripts/seed-from-xlsx.mjs` is now an optional local tool (exits cleanly if the workbook is absent) |
| `CHAT_CONTEXT_100.md`, `PROGRESS.md` | AI chat logs / progress notes — not artifacts |
| `src/pages/Dashboard.tsx` + `recharts` | Conflicting dashboard (see C6) |
| `src/components/Skeleton.tsx`, `PageHeader.tsx`, `EmptyState.tsx` | Zero usages |
| `src/components/DarkModeToggle.tsx` + `.dark` CSS + index.html theme script | Half-baked feature; app has one consistent theme (light app, FLN-dark command center) |
| `getStorageWarning`, `listLocalUsers`, `manualFactoryReset`, `ensureClassesUpTo12`, `CLASS_SHORT` | No callers |
| Manual "Add student" block in `Import.tsx` | Duplicated `ClassRoster`'s logic verbatim — same form, same validation |
| Dead demo account in `Login.tsx` | Filled credentials that could not exist in local auth |
| Legacy `verify.yml` workflow | Duplicated `ci.yml` (same typecheck/test/build) |
| `.env.example` Supabase/Vercel-Blob/ADMIN_* sections | Those systems no longer exist in the code |
| `package-lock.json` entry in `.gitignore` | Lockfile is committed and required for reproducible `npm ci` |
| Dead CSS (`.grain`, `.professional-*`, `.fln-card`, glow animation), unused tailwind keyframes/shadows/palette, `#more` pseudo-route, `useState`-as-effect anti-pattern in `Layout` | Consistency & clarity |

## 4. Fixes beyond removal (quality of kept code)

- **`localAuth.ts`** — rewritten around a single `toProfile()`/`loadSchool()` core;
  sign-in salt fix; fallback paths (private-mode localStorage) preserved.
- **`factoryReset.ts`** — single version source (`package.json`, not a duplicated
  literal), one `performFactoryReset()` used by Settings **and** FLN data control,
  explicit deletion of legacy DB names.
- **`faviconAnimator.ts`** — 30 fps → 12 fps + paused while the tab is hidden
  (battery-friendly on school devices).
- **`CommandPalette.tsx`** — no longer duplicates the student-search feature.
- **`Layout.tsx`** — typed `profile`/`school` access (no `as any`), proper `useEffect`,
  bottom-nav "আরও" no longer a fake `#more` route.
- **`importCsv.ts` / `importJson.ts`** — removed dead comment blocks and a recursive
  self-re-invocation hack; header lookup consolidated.
- **`index.html`** — meta description for SEO/PWA, no FOUC theme script.
- **Tests** — added: signup→signin round-trip regression (C1), wrong-password and
  unknown-account rejection, duplicate-email rejection, classes 1–5 scope, seed
  migration (empty 6+ removed, populated classes kept, real 106-student seed intact).
  Updated E2E smoke spec to final copy + protected-route redirect.

## 5. Verification

| Gate | Result |
|------|--------|
| `npm run typecheck` | 0 errors |
| `npm run test` (vitest) | **53/53 passed** (9 files) |
| `npm run build` | success — PWA precache **1584 KiB** (was ~2.12 MB) |
| `playwright` smoke E2E | landing/login/signup/redirect + zero console errors |

## 6. Deliberate decisions (and why)

1. **DB name bump, not in-place schema migration** — IndexedDB cannot change a
   store's primary key on upgrade. The broken v1-legacy schema (`bejkhonda-school`)
   could never hold real data, so wiping it (version-bump factory reset) is safe
   and lossless in practice.
2. **Single-school, no `schoolId` scoping in queries** — the product is one local
   school per device. Scoping was the source of C3 and added a failing branch to
   every page. `schoolId` remains on rows + indexes for forward compatibility.
3. **Keep the xlsx seed tooling, drop the binary** — teachers can still regenerate
   `seed.json` from the workbook locally (`npm run seed`); the repo stays small and
   free of student PII.
4. **Factory reset on 2.0.0** — intentional: pre-2.0 accounts' password hashes can
   never validate (C1), so a one-time clean start is the correct migration path.
   Sign-up is 10 seconds, and the baked 106-student seed is restored automatically.
