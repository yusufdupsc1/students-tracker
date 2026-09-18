# System Quality Baseline Report

**Document ID:** `QC-00-BASELINE`  
**Date:** 2026-09-20  
**Release Engineer:** Apex Release Engineering Lead  
**Scope:** Architecture, Route Matrix, Persistence, Seeding, Verification Tooling, Deployment, and Automated Baseline Capture  
**Status:** **PASS** (Baseline Captured, 100% Tests Passing, Tooling Operational)

---

## 1. Executive Summary & Verification Verdict

A reliable, reproducible quality baseline has been established across the Student Tracker repository. Prior to this baseline, test execution lacked a unified entry point, Playwright test reporters hung indefinitely on non-CI local terminal executions, and locator strict-mode collisions broke the smoke test suite.

All core verification pipelines (`typecheck`, `lint`, `test`, `build`, `e2e`, and `qc:baseline`) are now verified, non-interactive, and fully automated.

### Verification Status Matrix

| Pipeline / Tool | Command | Exit Code | Duration | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Typecheck** | `npm run typecheck` (`tsc --noEmit`) | `0` | ~1.5s | **PASS** |
| **Lint (Static Analysis)** | `npm run lint` (`tsc --noEmit`) | `0` | ~1.5s | **PASS** (Zero type/syntax errors) |
| **Unit / Integration Tests** | `npm run test` (`vitest run`) | `0` | ~20.2s | **PASS** (11 files, 69 tests) |
| **Production Build & PWA** | `npm run build` (`prebuild` + `vite build`) | `0` | ~9.8s | **PASS** (45 precached assets) |
| **E2E Smoke & Parity** | `npm run e2e` (`playwright test`) | `0` | ~42.2s | **PASS** (18/18 tests, Desktop & Mobile) |
| **Unified QC Gate** | `npm run qc` | `0` | ~1.2m | **PASS** |
| **Automated Baseline Capture**| `npm run qc:baseline` (`node scripts/capture-baseline.mjs`) | `0` | ~45s | **PASS** (8 screenshots + audit metrics) |

---

## 2. Real Architecture

The application is an **Offline-First Progressive Web Application (PWA)** engineered for primary and secondary school management in Bangladesh. It operates with **zero external backend dependencies**—no Supabase, Firebase, or central SQL server is required.

```
+-------------------------------------------------------------------------+
|                                Client Browser                           |
|                                                                         |
|  +------------------+   +--------------------+   +-------------------+  |
|  |   Presentation   |   |   State & Auth     |   |    Persistence    |  |
|  |------------------|   |--------------------|   |-------------------|  |
|  | React 18 SPA     |   | React Context      |   | Dexie.js (v6)     |  |
|  | React Router v6  |-->| LocalAuth (SHA256) |-->| IndexedDB         |  |
|  | Tailwind CSS 3.4 |   | dexie-react-hooks  |   | 'bejkhonda-school'|  |
|  | Recharts Visuals |   | Single-school mode |   | Quota Persistence |  |
|  +------------------+   +--------------------+   +-------------------+  |
|           ^                                                ^            |
|           | precaches assets                               | JSON/AES   |
|  +------------------+                            +-------------------+  |
|  | Workbox PWA SW   |                            | Encrypted Backup  |  |
|  | (vite-plugin-pwa)|                            | & Snapshots Engine|  |
|  +------------------+                            +-------------------+  |
+-------------------------------------------------------------------------+
```

### Core Architecture Components
1. **Frontend Engine:**
   - **Framework:** React 18.3.1 with React DOM 18.3.1.
   - **Language:** TypeScript 5.5.4 targeting ES2020.
   - **Bundler:** Vite 5.4.8 with Rollup manual chunking (`recharts`, `xlsx`, `qrcode`, `dexie`, `vendor`).
   - **Styling:** Tailwind CSS 3.4.10, PostCSS 8.4.45, Autoprefixer 10.4.20, native Bengali typography (`Hind Siliguri`, `Noto Sans Bengali`).
   - **Print Engine:** CSS `@media print` layout constrained to single-page A4 landscape/portrait with auto-remarks, signature blocks, and QR tokens.

2. **Data & Storage Layer:**
   - **IndexedDB Wrapper:** Dexie.js 4.0.8 with `dexie-react-hooks` 1.1.7 for reactive UI updates (`useLiveQuery`).
   - **Database Name:** `'bejkhonda-school'`.
   - **Storage Durability:** Proactive invocation of `navigator.storage.persist()` on app boot to protect against browser eviction under storage pressure.
   - **Failover:** LocalStorage fallbacks for restricted contexts (`bejkhonda-session`, `bejkhonda-users-fallback`, `bejkhonda-school-fallback`).

3. **Offline & Service Worker (PWA):**
   - **Plugin:** `vite-plugin-pwa` 0.20.5 with Google Workbox `generateSW`.
   - **Precache Manifest:** 45 core assets (HTML, CSS, JS chunks, Bengali webfonts, SVG/PNG icons) totaling ~2.67 MB.
   - **Navigation Strategy:** Workbox `navigateFallback: 'index.html'` allowing all deep routes to resolve client-side while offline.

4. **Security & Authentication:**
   - **Architecture:** 100% local in-browser cryptographic authentication.
   - **Hashing:** Web Crypto API SHA-256 with lowercased email as salt (`hashPassword(password, email)`).
   - **Demo Mode:** Single-click passwordless demo login (`signInDemoLocal`) generating dynamic salt-rotated credentials for the default school administrator.

---

## 3. Comprehensive Route Catalog

All routes are declared in `src/App.tsx` and managed via `react-router-dom` v6.26.2:

| Route Path | Page Component | Auth Required | Purpose & Capabilities |
| :--- | :--- | :---: | :--- |
| `/` | `Landing.tsx` | No | Marketing landing page, bento feature grid, stats overview, app launch CTAs. |
| `/login` | `Login.tsx` | No | Authentication form, credentials validation, 1-click Demo entry button. |
| `/signup` | `Signup.tsx` | No | New school registration, administrator credentials setup, initial schema link. |
| `/app` | `FLNCommandCenter.tsx` | **Yes** | National primary FLN cockpit, Bengali & Math baseline/midline/endline rubrics. |
| `/app/dashboard` | `Dashboard.tsx` | **Yes** | Academic KPI analytics, pass/fail matrix, grade distribution, subject averages. |
| `/app/roster` | `ClassRoster.tsx` | **Yes** | Class-wise student rosters (Classes 1–12), student profile cards, enrollment CRUD. |
| `/app/report-card` | `ReportCard.tsx` | **Yes** | 3-term integrated result card, GPA/merit calculation, A4 print layout, WhatsApp link. |
| `/app/mtr` | `MtrTracking.tsx` | **Yes** | Monthly Tracking Record (MTR) competency tracking for primary classes. |
| `/app/data-entry` | `DataEntryConsole.tsx`| **Yes** | Rapid tabular mark/rubric input console across classes and subjects. |
| `/app/skill-gap` | `SkillGapHeatmap.tsx` | **Yes** | Micro-skill gap matrix, vulnerable student identification, remedial tasks. |
| `/app/search` | `StudentSearch.tsx` | **Yes** | Real-time student search across roll, name, and guardian; direct navigation. |
| `/app/import` | `Import.tsx` | **Yes** | Excel (.xlsx), CSV, and JSON data import with pre-validation preview. |
| `/app/settings` | `Settings.tsx` | **Yes** | School details, grading thresholds, class subject slots, backup export/import. |
| `/app/qr-ids` | `QrIds.tsx` | **Yes** | Student ID cards with scannable QR codes for verification and offline lookup. |
| `/app/fln` | `FLNCommandCenter.tsx` | **Yes** | Alias to FLN Command Center. |
| `*` | Wildcard Navigate | — | Catch-all redirect to `/`. |

---

## 4. Data Persistence & Migration Model

The Dexie.js database (`bejkhonda-school`) maintains an additive migration history across 6 schema versions (`src/db/schema.ts`):

```typescript
// v1: Foundation
school: 'id',
gradingScale: 'minPercent',
classes: 'id',
students: 'id, classId, roll, &[classId+roll]',
mtrRecords: 'id, classId, studentId'

// v2: Snapshots
snapshots: '++id, createdAt'

// v3-v4: Multi-tenancy & Local Auth (Buggy index prefix)
users: 'id, &email, schoolId'

// v5: Primary Key Collapse Resolution
school: 'id',
gradingScale: 'minPercent, schoolId',
classes: 'id, schoolId',
students: 'id, schoolId, classId, roll, &[classId+roll]',
mtrRecords: 'id, schoolId, classId, studentId',
snapshots: '++id, schoolId, createdAt',
users: 'id, &email, schoolId'

// v6: Multi-Phase FLN Competency Rubrics
flnPhases: 'id, schoolId, classId, studentId, phase, subject'
```

### Critical Resiliency & Healing Logic
- **Primary-Key Collapse Healing:** In pre-v5 versions, declaring `schoolId` as the first index caused Dexie to treat `schoolId` as the primary key, collapsing 106 student rows into 1. In `src/db/seed.ts`, `seedDatabase()` detects any corrupted database (where class count < 12) and automatically wipes the collapsed tables, restores healthy tables, and reseeds without destroying teacher school details or user accounts.
- **Scope Normalization:** `normalizeSchoolId()` runs on app boot to ensure legacy rows lacking `schoolId: 'school'` are stamped so queries scoped by `schoolId` return complete records.

---

## 5. Demo Seed Data Pipeline

1. **Spreadsheet Source:** Root directory spreadsheet `Result_Card_Bejkhonda_v9_A4.xlsx`.
2. **Extraction Engine:** `scripts/seed-from-xlsx.mjs` executes automatically during `predev` and `prebuild`. It parses class sheets (`প্রথম` through `দ্বাদশ`), extracts student marks, attendance, and addresses, and generates:
   - `src/data/seed.json`: Canonical JSON snapshot.
   - `src/db/seedReal.ts`: Bundled TypeScript constant exporting `REAL_SCHOOL`, `REAL_CLASSES`, `REAL_STUDENTS`, `REAL_MTR_RECORDS`, and `REAL_FLN_RECORDS`.
3. **Runtime Seeder:** `src/db/seed.ts` loads 106 students across classes 1–5, provisions classes 6–12, configures grading scales, and sets up the demo administrator.

> [!CAUTION]
> **PII Protection Rule:** The spreadsheet `Result_Card_Bejkhonda_v9_A4.xlsx` contains real student information. To protect student privacy, zero student PII is copied into documentation or baseline captures. The automated capture script strictly masks all student names and guardian details in DOM screenshots.

---

## 6. Verification & Quality Commands
 
The repository provides the following verified commands:

```bash
# 1. Typecheck TypeScript codebase
npm run typecheck

# 2. Static Analysis / Lint Entry Point
npm run lint

# 3. Run unit & integration test suite
npm run test

# 4. Clean production build with PWA service worker generation
npm run build

# 5. Run end-to-end browser tests (Chromium Desktop & Mobile Pixel 5)
npm run e2e

# 6. Full Quality Gate (Lint + Test + Build + E2E)
npm run qc

# 7. Capture baseline screenshots, deep-link test, offline test, & performance metrics
npm run qc:baseline
```

---

## 7. Current Deployment Model

1. **Vercel Static Hosting (Primary):**
   - Configured in `vercel.json`.
   - Clean URL routing, immutable static asset caching (`/assets/*`), and catch-all rewrite to `/index.html` for single-page client routing.
   - Automatic zero-config deployments triggered on pushes to `main`.
2. **Docker / Self-Hosted Container:**
   - Multi-stage `Dockerfile`: Stage 1 runs Node 22 build; Stage 2 serves `dist/` via Nginx 1.27 Alpine.
   - Configured with `docker-compose.yml` and custom `nginx.conf` supporting gzip/brotli compression, security headers (X-Frame-Options, CSP, Referrer-Policy), and PWA service worker cache controls.
3. **Continuous Integration (GitHub Actions):**
   - `.github/workflows/verify.yml`: Runs `typecheck`, `test`, `build` on Node 22.
   - `.github/workflows/ci.yml`: Runs quality checks, Playwright E2E with Chromium, and Lighthouse CI.

---

## 8. Baseline Audit Results

### A. Baseline Screenshots Captured
Automated screenshots captured under `docs/qc/screenshots/` (PII strictly redacted):

| Viewport | Login Screen | Dashboard Cockpit | Report Card (A4 Layout) | Settings Page |
| :--- | :---: | :---: | :---: | :---: |
| **Desktop (1280x800)** | [`login-desktop.png`](screenshots/login-desktop.png) | [`dashboard-desktop.png`](screenshots/dashboard-desktop.png) | [`report-card-desktop.png`](screenshots/report-card-desktop.png) | [`settings-desktop.png`](screenshots/settings-desktop.png) |
| **Mobile (375x667)** | [`login-mobile.png`](screenshots/login-mobile.png) | [`dashboard-mobile.png`](screenshots/dashboard-mobile.png) | [`report-card-mobile.png`](screenshots/report-card-mobile.png) | [`settings-mobile.png`](screenshots/settings-mobile.png) |

### B. Deep-Link to Protected Routes Check
- **Test:** Unauthenticated requests dispatched directly to `/app/report-card?class=3&roll=5`, `/app/settings`, and `/app/dashboard`.
- **Finding:** All protected routes successfully redirect to `/login` once the IndexedDB boot phase settles.
- **Defect Identified:** The destination path and query parameters (`?class=3&roll=5`) are discarded during redirect. Upon logging in, the user is redirected to the default route `/app` rather than their requested destination.

### C. Warm-Cache Offline Reload Check
- **Test:** Browser service worker primed with 45 precached assets; network switched to 100% offline via Playwright CDP (`setOffline(true)`); page hard-reloaded.
- **Finding:** **PASS**. The application reloaded successfully from the Workbox service worker cache without network requests. Rendered header: *"বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"*.

### D. Browser Console & Network Health
- **Test:** Full route traversal with console listeners and network failure interceptors.
- **Finding:** **PASS**. Zero uncaught JavaScript runtime exceptions, zero unhandled promise rejections, and zero 4xx/5xx HTTP request failures.

### E. Navigation & Performance Timings
Collected on desktop preview server via Navigation Timing API:

| Metric | Landing (`/`) | Login (`/login`) | Dashboard (`/app/dashboard`) |
| :--- | :---: | :---: | :---: |
| **TTFB (Time to First Byte)** | 7.7 ms | 3.0 ms | 5.1 ms |
| **DOM Content Loaded** | 174.7 ms | 67.0 ms | 116.4 ms |
| **First Contentful Paint (FCP)**| 132 ms | 52 ms | 100 ms |
| **Load Event Complete** | 174.9 ms | 67.2 ms | 116.7 ms |

---

## 9. Risks, Blind Spots & Technical Assumptions

1. **Student PII in Root Repository Artifacts:** The root Excel file `Result_Card_Bejkhonda_v9_A4.xlsx` contains actual names and marks of students. If pushed to a public repository, this presents a severe data privacy violation. Anonymization or synthetic test fixtures should replace production data in open source.
2. **Missing Linter / Code Style Enforcement:** Neither ESLint, Biome, nor Prettier is installed. Code formatting, import hygiene, and hook dependency checks are not statically verified.
3. **Heading Hierarchy (A11y/SEO Conflict):** `src/components/AppLogo.tsx` wraps its logo title text in an `<h1>`. Every page rendering `AppLogo` ends up with multiple `<h1>` elements, conflicting with accessibility standards and causing strict locator collisions in automated tests.
4. **Deep-Link Return URL Drop:** `src/components/ProtectedRoute.tsx` unconditionally redirects unauthenticated users to `/login` without setting `state={{ from: location }}` or a URL redirect parameter.
5. **Local LHCI CLI Gap:** `package.json` specifies `"lhci": "lhci autorun"`, but `@lhci/cli` is not installed locally in `devDependencies`. It currently succeeds only in CI where `treosh/lighthouse-ci-action` provides the CLI runner.

---

## 10. Reproducibility Guide for Future Engineers

To reproduce this exact baseline from a clean workspace:

```bash
# 1. Clean installation of dependencies
npm ci

# 2. Run unit & integration tests
npm run test

# 3. Compile TypeScript & build PWA distribution bundle
npm run build

# 4. Run Playwright E2E tests (Desktop & Mobile)
npm run e2e

# 5. Capture screenshots and generate baseline metrics
npm run qc:baseline
```
All outputs will be updated in `docs/qc/screenshots/` and `docs/qc/baseline-metrics.json`.
