# Agent Guide — students-tracker

Offline-first PWA (React 18 + TS + Vite + Tailwind + Dexie/IndexedDB) for Bejkhonda School result tracking. Bengali UI, mobile-first, no backend.

## Verification commands

| Purpose | Command | Notes |
|---|---|---|
| Typecheck / static types | `npm run typecheck` | `tsc --noEmit` (strict) |
| Unit + component tests | `npm run test` | vitest, jsdom + fake-indexeddb |
| Tests with coverage | `npm run test:coverage` | 85% threshold on `src/lib` (see `vite.config.ts` coverage block) |
| ESLint | `npm run lint:eslint` | `eslint src --ext .ts,.tsx` |
| Prettier check | `npm run lint:prettier` | `prettier --check` on src |
| Production build + PWA | `npm run build` | runs `prebuild` seed + `vite build` |
| Full verify gate | `npm run verify` | typecheck + test + build |
| Full QC gate | `npm run qc` | lint + test + build + e2e |

## Constraints

- **E2E (Playwright)** and **Lighthouse CI** run in GitHub Actions only (`.github/workflows/ci.yml`). Playwright browsers cannot be installed in this sandbox, so `npm run e2e` / `npm run gate` are not locally runnable here.
- `node_modules` is not installed; run `npm ci` before executing test/build commands locally.
- Do not commit unless explicitly asked.

## Test conventions

- Unit tests live alongside source: `src/**/*.test.{ts,tsx}`.
- DB tests use `fake-indexeddb/auto` (global setup in `src/test/setup.ts`) and clear tables in `beforeEach`.
- New test files target previously-untouched modules: `schoolScope`, `factoryReset`, `importXlsx`, `AuthContext`, plus `calculations` edge cases.
- Component tests use `@testing-library/react`.

## Project structure

- `src/lib/` — calculations, auth, backup, import (xlsx/json/csv), persistence, schoolScope, factoryReset, navigation, phone, encryptedBackup
- `src/db/` — schema (Dexie v17, `APP_SUPPORTED_SCHEMA_VERSION` in `src/lib/bootPreflight.ts`), seed, snapshots, seedReal
- `src/pages/` — route pages (Dashboard, Roster, ReportCard, MtrTracking, Settings, Import, Login, Signup, …)
- `src/components/` — shared components (Layout, AppLogo, ProtectedRoute, ErrorBoundary, …)
- `tests/e2e/` — Playwright smoke, release-gate, accessibility, print-parity, navigation
- `docs/qc/` — QC baseline, screenshots, release readiness
