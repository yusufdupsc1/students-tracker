# Open Quality Findings & Roadmap Matrix

**Document ID:** `QC-00-OPEN-FINDINGS`  
**Date:** 2026-09-20  
**Release Engineer:** Apex Release Engineering Lead  
**Scope:** Actionable findings, architectural risks, and implementation targets for Prompts 2–10  
**Overall Baseline Status:** **PASS WITH ADVISORIES** (Baseline functional; 10 open findings identified for remediation)

---

## 1. Findings Prioritization Matrix

| ID | Priority | Category | Component / Target File | Description | Target Prompt | Status |
| :---: | :---: | :---: | :--- | :--- | :---: | :---: |
| **F-01** | **P0** | Security / Privacy | `Result_Card_Bejkhonda_v9_A4.xlsx`<br>`scripts/seed-from-xlsx.mjs`<br>`src/db/seedReal.ts` | Student PII exposure risk: real school student records tracked in repository. | Prompt 2 | **OPEN** |
| **F-02** | **P1** | Architecture / UX | `src/components/ProtectedRoute.tsx`<br>`src/pages/Login.tsx` | Deep-link destination drop: unauthenticated redirect to `/login` discards target URL. | Prompt 3 | **OPEN** |
| **F-03** | **P1** | Accessibility / A11y | `src/components/AppLogo.tsx` | Semantic HTML hierarchy defect: `<h1 className="...">` inside `AppLogo` violates single-H1 rule. | Prompt 4 | **OPEN** |
| **F-04** | **P1** | Tooling / Quality | `package.json`<br>`.eslintrc.cjs` / `biome.json` | Missing static linter: no ESLint, Biome, or Prettier configured for syntax/style enforcement. | Prompt 5 | **OPEN** |
| **F-05** | **P2** | DevOps / Performance | `package.json`<br>`lighthouserc.json` | Broken local `lhci` runner: `@lhci/cli` absent from `devDependencies`, failing `npm run lhci` locally. | Prompt 6 | **OPEN** |
| **F-06** | **P2** | PWA / Cache Sync | `src/main.tsx`<br>`vite.config.ts` | SW update notification gap: no UI banner when a new service worker version is waiting or active. | Prompt 7 | **OPEN** |
| **F-07** | **P2** | Resilience / Storage | `src/lib/persistence.ts`<br>`src/components/Layout.tsx` | Storage quota and backup SLA visibility: user has no visual cue when backup freshness exceeds 7 days. | Prompt 8 | **OPEN** |
| **F-08** | **P2** | Test Tooling | `scripts/inspect_all.mjs` | Hardcoded development port: UI audit script assumes port 5173 without fallback to preview 4173. | Prompt 9 | **OPEN** |
| **F-09** | **P3** | Responsive UI | `src/pages/ClassRoster.tsx`<br>`src/pages/SkillGapHeatmap.tsx`<br>`src/pages/MtrTracking.tsx` | Mobile horizontal table scroll: dense data grids lack sticky headers and scroll indicators on 375px. | Prompt 10 | **OPEN** |
| **F-10** | **P3** | Build Optimization | `vite.config.ts`<br>`src/lib/calculations.ts` | Chunk size optimization: vendor chunks for `xlsx` (429 kB) and `recharts` (326 kB) load on initial parse. | Prompts 2–10 | **OPEN** |

---

## 2. Detailed Finding Specifications

### F-01: Student PII Exposure in Seed Assets [P0]
- **Target Files:**
  - `Result_Card_Bejkhonda_v9_A4.xlsx` (Root spreadsheet)
  - `scripts/seed-from-xlsx.mjs` (Spreadsheet parser)
  - `src/db/seedReal.ts` (Baked bundle seed data)
  - `src/data/seed.json` (Parsed intermediate JSON)
- **Problem Statement:** The repository tracks real student records from Bejkhonda Primary School (student names, rolls, marks, attendance, guardian names). Committing or distributing this data violates student privacy standards.
- **Remediation Plan:**
  1. Implement a data anonymization transformer in `scripts/seed-from-xlsx.mjs` with an `--anonymize` or `--synthetic` flag.
  2. Replace real student and guardian names in committed sample seeds with culturally authentic Bengali synthetic names (e.g., "সাকিব হাসান", "ফাতিমা আক্তার").
  3. Ensure production spreadsheets are added to `.gitignore`.
- **Verification Criteria:** `git grep -i "Result_Card"` verifies no unmasked personal names exist in tracked seed files.

---

### F-02: Deep-Link Destination Dropped on Authentication Redirect [P1]
- **Target Files:**
  - `src/components/ProtectedRoute.tsx`
  - `src/pages/Login.tsx`
- **Problem Statement:** When an unauthenticated teacher clicks a shared direct link (such as `/app/report-card?class=3&roll=5` or `/app/settings`), `ProtectedRoute` redirects to `/login` via `<Navigate to="/login" replace />`. The intended destination URL and search parameters are lost. Following login, `Login.tsx` navigates directly to `/app`, forcing the teacher to manually re-navigate and find the student again.
- **Remediation Plan:**
  1. In `ProtectedRoute.tsx`, preserve location state: `<Navigate to="/login" state={{ from: location }} replace />`.
  2. In `Login.tsx`, read `location.state?.from` and navigate to the requested path upon successful login, falling back to `/app`.
- **Verification Criteria:** Playwright test navigates unauthenticated to `/app/report-card?class=3&roll=5`, performs demo login, and verifies URL settles at `/app/report-card?class=3&roll=5`.

---

### F-03: Multiple H1 Semantic Hierarchy Violation [P1]
- **Target Files:**
  - `src/components/AppLogo.tsx`
- **Problem Statement:** Line 176 of `AppLogo.tsx` wraps the brand title in an `<h1>`:
  ```tsx
  <h1 className="font-heading font-bold ...">{title}</h1>
  ```
  Every page that includes `AppLogo` (Landing header, Login card, Signup card) renders multiple `<h1>` elements. This degrades SEO ranking, violates WCAG 2.1 heading hierarchy guidelines, and causes Playwright strict-mode locator collisions (`locator('h1')` resolving to multiple elements).
- **Remediation Plan:**
  1. In `AppLogo.tsx`, replace the `<h1 ...>` wrapper with an accessible `<span>` or configurable tag (defaulting to `span`), preserving exact visual styling and typography classes.
  2. Verify that each page contains exactly one semantic `<h1>` representing the page's primary title.
- **Verification Criteria:** Automated DOM check confirms exactly one `<h1>` tag per route.

---

### F-04: Lack of Static Code Quality Linter [P1]
- **Target Files:**
  - `package.json`
  - `.eslintrc.cjs` or `biome.json`
- **Problem Statement:** The repository currently has zero linting configuration. Only TypeScript typechecking (`tsc --noEmit`) runs. Code styling, unused variables, unhandled async promises, and React hook dependencies (`react-hooks/exhaustive-deps`) are not statically audited.
- **Remediation Plan:**
  1. Add ESLint or Biome with `eslint-plugin-react-hooks` and TypeScript support.
  2. Add `npm run lint` and integrate into `npm run qc` and `.github/workflows/verify.yml`.
- **Verification Criteria:** `npm run lint` executes in < 5 seconds and exits with code 0.

---

### F-05: Broken Local Lighthouse CI Command [P2]
- **Target Files:**
  - `package.json`
  - `lighthouserc.json`
- **Problem Statement:** `package.json` includes `"lhci": "lhci autorun"`, but `@lhci/cli` is omitted from `devDependencies`. While CI passes using the GitHub Action `treosh/lighthouse-ci-action@v12`, local developers running `npm run lhci` encounter a missing command error.
- **Remediation Plan:**
  1. Add `@lhci/cli` to `devDependencies` or provide a lightweight local auditing script using Chromium DevTools.
  2. Verify `npm run lhci` executes locally against `npm run preview`.
- **Verification Criteria:** `npm run lhci` runs and generates audit reports on local ports.

---

### F-06: Missing Service Worker Update User Notification [P2]
- **Target Files:**
  - `src/main.tsx`
  - `vite.config.ts`
- **Problem Statement:** `vite-plugin-pwa` is configured with `registerType: 'autoUpdate'`. When a new build is deployed, the new service worker activates and claims clients in the background, but users actively interacting with form entries or reports are given no notification that new code was loaded, creating potential state divergence.
- **Remediation Plan:**
  1. Implement a subtle toast banner using `virtual:pwa-register` callbacks: "নতুন সংস্করণ উপলব্ধ — রিলোড করুন".
  2. Provide a 1-click reload button that activates the waiting service worker.
- **Verification Criteria:** Simulated service worker update triggers notification toast.

---

### F-07: Backup SLA & Quota Durability Visibility [P2]
- **Target Files:**
  - `src/lib/persistence.ts`
  - `src/lib/backup.ts`
  - `src/components/Layout.tsx`
- **Problem Statement:** In offline-first applications, data loss occurs when a user operates in private mode or clears site storage without frequent backups. While `backup.test.ts` contains unit tests for 7-day backup SLA tracking, the UI shell lacks a visible reminder when the backup is stale.
- **Remediation Plan:**
  1. Read last backup timestamp from `db.snapshots` or localStorage.
  2. If `daysSinceLastBackup > 7`, render a non-intrusive warning chip in the navigation header linking to `/app/settings`.
- **Verification Criteria:** Test triggers warning chip when simulated backup age exceeds 7 days.

---

### F-08: Hardcoded Dev Port in UI Audit Script [P2]
- **Target Files:**
  - `scripts/inspect_all.mjs`
- **Problem Statement:** `scripts/inspect_all.mjs` hardcodes `http://localhost:5173` (the Vite dev server port). Running `npm run audit:ui` when only the production preview server is running on port 4173 causes all requests to fail.
- **Remediation Plan:**
  1. Allow port configuration via `PORT` environment variable.
  2. Add automatic server discovery or reuse `scripts/capture-baseline.mjs` server detection.
- **Verification Criteria:** `npm run audit:ui` succeeds against port 4173 or 5173.

---

### F-09: Mobile Table Horizontal Scroll Ergonomics [P3]
- **Target Files:**
  - `src/pages/ClassRoster.tsx`
  - `src/pages/SkillGapHeatmap.tsx`
  - `src/pages/MtrTracking.tsx`
- **Problem Statement:** On narrow screens (e.g. 375px mobile viewports), dense tabular grids cause layout crowding. If horizontal scroll containers lack explicit indicators (`overflow-x-auto` with shadow cues), teachers on low-cost Android phones struggle to discover off-screen columns.
- **Remediation Plan:**
  1. Standardize table containers with `overflow-x-auto` and horizontal scroll hints.
  2. Freeze the roll and student name columns (`sticky left-0`) for horizontal scanning.
- **Verification Criteria:** Mobile viewport screenshots demonstrate sticky student identifiers and clean scrolling without page body overflow.

---

### F-10: Bundle Splitting & Dynamic Imports for Bulky Vendors [P3]
- **Target Files:**
  - `vite.config.ts`
  - `src/pages/Import.tsx`
- **Problem Statement:** `xlsx` (SheetJS) is 429 kB and `seed.json` is 406 kB. While `xlsx` is chunked, importing it statically in `Import.tsx` loads the chunk whenever the route is loaded rather than on-demand when a file is actually dropped.
- **Remediation Plan:**
  1. Lazy-load `xlsx` via dynamic `import('xlsx')` only when the user uploads an `.xlsx` file in `Import.tsx`.
- **Verification Criteria:** Initial network payload of `/app/import` drops by ~140 kB gzipped.
