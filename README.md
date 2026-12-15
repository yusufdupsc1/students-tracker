# Bejkhonda School — Offline-First Result & Tracking PWA

[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646cff?logo=vite)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38bdf8?logo=tailwindcss)](https://tailwindcss.com/)
[![Dexie](https://img.shields.io/badge/Dexie-4.0-ff6b6b?logo=sqlite)](https://dexie.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Offline-first Progressive Web App for primary school result management, daily attendance, FLN/MTR diagnostic monitoring, A4 two-page report card printing, and QR ID generation. Built with React 18, TypeScript, Tailwind CSS, Vite, Workbox PWA, and local IndexedDB via Dexie.js — **no backend required to run**. An optional Supabase sync (see [SUPABASE_SETUP.md](SUPABASE_SETUP.md)) replicates outbox mutations when `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` are set; without them the app is fully local/offline. ⚠️ Sync auth caveat: app login is local PBKDF2 (`localAuth.ts`), while the Supabase RPC/RLS require Supabase Auth (`auth.uid()`) — see `AGENTS.md` "Known critical issues" before enabling sync with real student data.

---

## Setup & Local Development

### Prerequisites

- Node.js ≥ 18 (`22.x` in CI)
- npm ≥ 9

### Installation

```bash
git clone https://github.com/yusufdupsc1/students-tracker.git
cd students-tracker
npm ci
npm run dev
```

### Common Scripts

| Script                         | Purpose                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `npm run dev`                  | Run Vite dev server (runs `predev` seed check)                                                    |
| `npm run build`                | Strict `tsc --noEmit` + Vite production + PWA build                                               |
| `npm run typecheck`            | TypeScript strict type checking                                                                   |
| `npm run test`                 | Run Vitest unit & component tests (with v8 coverage on `src/lib/**`)                              |
| `npm run lint`                 | Token linter, contrast checker, ESLint (`--max-warnings=0`), and `tsc --noEmit`                   |
| `npm run lint:prettier`        | Check formatting across `src/**/*.{ts,tsx,js,jsx,json,md}`                                        |
| `npm run lint:staged`          | Run ESLint & Prettier on git staged files (invoked by `.githooks/pre-commit`)                     |
| `npm run seed`                 | Run workbook seed generator (preserves synthetic `src/data/seed.json` unless `ALLOW_REAL_SEED=1`) |
| `npm run seed:reset`           | Restore clean tracked `src/data/seed.json` and remove stale `dist/`                               |
| `npm run verify`               | Run `typecheck` + `test` + `build`                                                                |
| `npm run verify:overflow`      | Static mobile horizontal-overflow & layout guard                                                  |
| `npm run verify:text-overlap`  | Static Bengali typography overlap guard                                                           |
| `npm run verify:budget`        | Production bundle & font size budget check                                                        |
| `npm run verify:no-dev-routes` | Verify dev routes (`/tokens`, `/typography-lab`, `/dev/*`) are absent in `dist/`                  |
| `npm run verify:no-pii`        | Scan `dist/` for PII markers                                                                      |

### Pre-Commit Hook

Running `npm ci` (via `prepare`) or `npm run prepare` configures `.githooks` as `core.hooksPath`, running ESLint (`--max-warnings=0`) and Prettier checks automatically on staged files before commit.

---

## Architecture

```
Browser Runtime (100% Client-Side)
 ├── React 18 + React Router 6 (lazy route chunks)
 ├── Dexie.js v4 (IndexedDB `bejkhonda-school`, schema v17)
 │    ├── Transactional writes (`db.transaction("rw", ...)`)
 │    ├── Pre-destructive snapshots (last 5 retained)
 │    └── Web Locks (`navigator.locks`) + `BroadcastChannel("bejkhonda-db-sync")`
 ├── Service Worker (`vite-plugin-pwa`, `injectManifest` from `src/sw.ts`)
 └── Rollup Vendor Chunks: `vendor`, `dexie`, `recharts`, `xlsx`, `qrcode`
```

- **Auth & Roles (`src/lib/localAuth.ts`)**: First-run setup creates the initial `admin` user. Subsequent signups default to `teacher` pending admin approval. Passwords use WebCrypto PBKDF2-HMAC-SHA256 (`210,000` iterations, per-user random salt, versioned `pbkdf2$v2$...`), failing closed if `crypto.subtle` is absent.
- **Calculations (`src/lib/calculations.ts`)**: Single source of truth for term/annual GPAs, Policy A pass/fail rules, per-subject annual averages, merit ranks, and grading scale thresholds (`passThreshold`).
- **Attendance (`src/lib/attendance.ts`, `src/lib/attendanceAnalytics.ts`)**: `computeStudentAttendanceRate` derives student percentages from `db.attendance` with fallback to manual `student.attendance`, returning `null` (`"—"` in UI) when unrecorded.
- **FLN & MTR (`src/lib/flnAnalytics.ts`, `src/pages/FLNCommandCenter.tsx`, `src/pages/MtrTracking.tsx`)**: 10-skill baseline/midline/endline rubric grids and skill-gap heatmap with debounced transactional read-modify-write persistence.

---

## IndexedDB Data Model (`src/db/schema.ts`, Schema v17)

| Store           | Primary Key & Indexes                                                                   | Purpose                                                                                      |
| --------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `school`        | `id`                                                                                    | School profile, head/class teacher names, `academicYear`, `termWeights`, `logoUrl` (DataURL) |
| `gradingScale`  | `minPercent`, `schoolId`                                                                | Configured GPA/grade boundaries & remarks                                                    |
| `classes`       | `id`, `schoolId`                                                                        | Per-class subject definitions (`fullMarks`, `sections`)                                      |
| `students`      | `id`, `schoolId`, `classId`, `roll`, `&[classId+roll]`                                  | Student roster, term marks (`termMarks`), guardian contact, manual attendance fallback       |
| `attendance`    | `id`, `schoolId`, `classId`, `studentId`, `date`, `[classId+date]`, `&[studentId+date]` | Daily present/absent/leave logs                                                              |
| `flnPhases`     | `id`, `schoolId`, `classId`, `studentId`, `phase`, `subject`                            | 10-skill FLN assessment scores (baseline/midline/endline)                                    |
| `mtrRecords`    | `id`, `schoolId`, `classId`, `studentId`                                                | Government MTR tri-state competency records                                                  |
| `snapshots`     | `++id`, `schoolId`, `createdAt`                                                         | Pre-mutation rollback snapshots (up to 5 retained)                                           |
| `users`         | `id`, `&email`, `schoolId`                                                              | Local authentication accounts (`admin`/`teacher`/`viewer`)                                   |
| `localProfiles` | `id`, `&email`, `schoolId`                                                              | Local user profile records                                                                   |
| `meta`          | `key`                                                                                   | Internal DB flags (`initialSeedDone`, etc.)                                                  |

---

## Dexie Migration Policy

1. **Additive Versioning Only:** Never modify a previously shipped `this.version(N).stores(...)` block in `src/db/schema.ts`. Always add a new `this.version(N + 1)` block with an `.upgrade(async (tx) => ...)` handler when transforming records.
2. **Primary Key Changes Require Staging:** IndexedDB cannot change an object store's keyPath in place (as seen in `v10–v12` for `localProfiles`). Stage rows into a temporary `_mig_*` store, drop and recreate the target store, copy rows back, and delete the staging store.
3. **Orphan & Data Integrity Repair:** Cascading deletes (`ClassRoster` student removal) and schema upgrades (through `v17`) clean up orphaned rows across `mtrRecords`, `flnPhases`, and `attendance`.
4. **Non-Destructive Seeding:** `seedDatabase()` checks `db.meta` and existing counts and never overwrites user-entered school, student, or auth records.
5. **Pre-Destructive Snapshots:** Bulk imports (`applyImport`) and resets capture a full JSON snapshot before mutating tables.

See also [ADR 0001](docs/adr/0001-offline-first-data-architecture.md) and [ADR 0005](docs/adr/0005-offline-sync-and-conflict-policy.md).
