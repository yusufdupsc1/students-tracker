# Architecture Documentation

## Overview

Bejkhonda School Tracker is an **offline-first Progressive Web App (PWA)** built
with React, TypeScript, and Dexie.js. It requires no backend — all data persists
in the browser's IndexedDB. It serves a primary school: **classes 1–5**.

## Design principles

1. **Offline-first** — works without internet after first load (Workbox precache)
2. **Privacy-first** — no data leaves the device; no tracking, no cookies
3. **Mobile-first** — responsive, Bengali-first UI with self-hosted fonts
4. **Single source of truth** — domain types in `src/types`, grading rules in
   `src/lib/calculations.ts`, class scope in `src/lib/classes.ts`
5. **Zero-config** — no database setup, no environment variables

## System architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Browser (Client)                     │
│                                                          │
│  ┌────────────┐    ┌──────────────┐    ┌──────────────┐ │
│  │   React    │───▶│  Dexie.js    │───▶│  IndexedDB   │ │
│  │  (pages +  │    │  (ORM layer) │    │ bejkhonda-   │ │
│  │ components)│    └──────────────┘    │ school-v2    │ │
│  └─────┬──────┘                        └──────────────┘ │
│        │                                                 │
│  ┌─────▼──────────────────────────────────────────────┐  │
│  │ lib/ — pure business logic (no UI)                 │  │
│  │  calculations · classes · imports · backup ·       │  │
│  │  localAuth · factoryReset · persistence            │  │
│  └────────────────────────────────────────────────────┘  │
│        │                                                 │
│  ┌─────▼──────┐   ┌──────────────────────────────────┐  │
│  │  Workbox   │   │  localStorage: session, recent   │  │
│  │ service    │   │  searches, app version           │  │
│  │ worker     │   └──────────────────────────────────┘  │
│  └────────────┘                                          │
└─────────────────────────────────────────────────────────┘
         (no server — zero network calls at runtime)
```

## Startup sequence (`src/main.tsx`)

1. **Factory-reset check** (`lib/factoryReset.ts`) — compares `package.json`
   version with the stored one; on mismatch, wipes all local storage once and
   reloads (the safe path for breaking migrations).
2. **IndexedDB health check** + `navigator.storage.persist()` request.
3. **Seed** (`db/seed.ts`) — if `classes` is empty, load `src/data/seed.json`
   (real school data); then `ensurePrimaryClassesOnly()` (1–5 exist, empty 6+
   removed).
4. **React render** — `App` gates the UI behind an init promise (splash screen),
   registers the service worker.

## Routing (`src/App.tsx`)

| Route | Page | Access |
|-------|------|--------|
| `/` | Landing (marketing) | public |
| `/login`, `/signup` | Local auth | public |
| `/app` | **FLN Command Center** (dashboard) | protected |
| `/app/roster` | Class roster (CRUD) | protected |
| `/app/report-card` | Report cards (single/batch, print) | protected |
| `/app/mtr` | MTR entry / summary / official form | protected |
| `/app/search` | Student search | protected |
| `/app/import` | Import, export, backup, snapshots | protected |
| `/app/qr-ids` | Student QR IDs | protected |
| `/app/settings` | School profile, scale, subjects, reset | protected |

All `/app/*` routes are wrapped in `FLNTheme` (dark command-center chrome) →
`ProtectedRoute` (local session check) → `Layout` (sidebar + mobile nav).
Pages are lazy-loaded with `Suspense` + `ErrorBoundary`.

## Data layer

- **One database, natural primary keys** (`db/schema.ts`): `school(id)`,
  `gradingScale(minPercent)`, `classes(id)`, `students(id, &[classId+roll])`,
  `mtrRecords(id)`, `snapshots(++id)`, `users(id, &email)`. `schoolId` is a plain
  index — the app is a single local school, and queries are global.
- **Business rules** (`lib/calculations.ts`): blank mark = *Incomplete* (never
  0); subject-wise fail below the scale's pass threshold; average % uses the full
  denominator; merit rank uses competition ranking.
- **Snapshots** (`db/snapshots.ts`): automatic snapshot (max 5, 4 MB guard)
  before every destructive op (import, backup restore, snapshot restore) → undo.
- **Import pipeline**: file → parser (xlsx/csv/json) → `ImportResult` preview
  with per-row warnings → user confirms → atomic `applyImport`.
- **Backup**: full JSON (`lib/backup.ts`) and encrypted JSON
  (AES-256-GCM + PBKDF2, `lib/encryptedBackup.ts`).

## Auth

Local only (`lib/localAuth.ts`): users in Dexie, session in localStorage,
passwords `SHA-256(email::password)` via WebCrypto (same salt on signup and
sign-in). Multi-tab session sync via the `storage` event.

## Code splitting

`React.lazy` per page; manual chunks in `vite.config.ts`:
- `vendor` — React, ReactDOM, React Router
- `dexie` — Dexie + hooks
- `xlsx` — SheetJS (only loaded when importing Excel)
- `qrcode` — QR generation

## Styling

- Tailwind CSS 3, design tokens in `tailwind.config.js`
  (`bd-green`, `bd-red`, `gold`).
- Self-hosted fonts: Hind Siliguri (primary) + Noto Sans Bengali (fallback),
  split by `unicode-range`, `font-display: swap`.
- Print stylesheet (`print.css`) for report cards and the MTR official form.

## Testing

- **Vitest** (jsdom + fake-indexeddb): calculations, imports, backup/restore,
  snapshots, local auth (incl. signup→signin regression), seed migration,
  class scope.
- **Playwright** (E2E): public pages render, protected routes redirect,
  zero console errors.
- **CI** (GitHub Actions): typecheck → tests → build → E2E → Lighthouse.

## Performance

Production precache ≈ **1.58 MB** (39 entries). Route-level code splitting keeps
the initial load to app shell + dexie + vendor; xlsx/qrcode load on demand.
Optimizations: font subsetting, `font-display: swap`, low-FPS decorative favicon
animation (paused when hidden).
