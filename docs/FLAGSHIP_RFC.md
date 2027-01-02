# RFC 001: Architecture Audit & Flagship Technical Blueprint (Offline-First Primary School PWA)

- **Target System:** Bejkhonda School Management System (`yusufdupsc1/students-tracker`)
- **Target Audience:** Primary Schools (Classes 1–5), Directorate of Primary Education (DPE) context, Bangladesh
- **Author:** Senior Staff Frontend & PWA Systems Architect
- **Status:** Approved Blueprint (Pre-Implementation State)
- **Document Path:** `docs/FLAGSHIP_RFC.md`
- **Scope of Audit:** `src/db/schema.ts`, `src/types/index.ts`, `src/App.tsx`, `src/lib/*`, `src/pages/*`, `vite.config.ts`, `package.json`

---

## 1. Executive Summary & Context

The **Bejkhonda School Tracker** is designed to provide primary schools across Bangladesh with an institutional-grade, 100% offline-first Progressive Web Application (PWA) for managing student records, terminal marks, Foundational Literacy and Numeracy (FLN) competency tracking, Master Tabulation Register (MTR) generation, bulk A4 duplex report card printing, and QR student identity issuance.

Operating in rural and semi-urban primary schools imposes hard technical constraints:
1. **Infrastructure Reality:** Low-end Android smartphones and entry-level tablets (2GB RAM, slow octa-core or quad-core SoCs) operating over intermittent 2G/3G cellular networks or entirely offline during school hours.
2. **User Experience Reality:** Primary school head teachers and assistant teachers entering hundreds of marks using native Bengali mobile keyboards (e.g., Ridmik, Bijoy, Gboard) where standard ASCII numeric inputs fail.
3. **Data Sovereignty Reality:** Zero ongoing cloud subscription costs, zero server maintenance overhead, and 100% local IndexedDB storage with safe peer-to-peer data backup and restoration.

This engineering RFC establishes the architectural blueprint across five core pillars: Domain Typing & Schemas, Teacher Workflows, Performance & Resource Budgets, Reliability & Observability, and a phased execution roadmap.

---

## 2. Pillar 1: Domain & Schema Architecture

### 2.1 Core Domain Models & Strong Typing

The core entity models must strictly reflect the organizational structure of Bangladesh Primary Schools (Classes 1 through 5, eliminating obsolete secondary school streams like Science/Arts/Commerce). All domain interfaces must reside in `src/types/index.ts` as the single canonical source of truth.

```typescript
// --- Canonical Domain Models (src/types/index.ts) ---

export type PrimaryClassId = 1 | 2 | 3 | 4 | 5;
export type TermKey = "term1" | "term2" | "term3";
export type AnnualTermKey = TermKey | "annual";
export type UserRole = "admin" | "teacher" | "viewer";
export type FLNPhase = "baseline" | "midline" | "endline";
export type FLNSubject = "bangla" | "english" | "math";
export type Gender = "male" | "female" | "other";

/** School institution configuration and civic metadata */
export interface School {
  id: string; // Fixed 'school' for single-school local installation
  name: string; // e.g., 'বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়'
  village: string; // গ্রাম / এলাকা
  postOffice: string; // ডাকঘর
  upazila: string; // উপজেলা
  district: string; // জেলা
  eiin?: string; // EIIN (optional primary identifier)
  establishedYear?: string;
  phone?: string;
  email?: string;
  academicYear: string; // e.g., '2026'
  session: string; // e.g., '2026'
  logoUrl?: string; // Strict 64KB compressed WebP/PNG DataURL for print crests
  examTerms: string[]; // ['১ম প্রান্তিক', '২য় প্রান্তিক', '৩য় প্রান্তিক (বার্ষিক)']
  termWeights?: { term1: number; term2: number; term3: number }; // Default: 34, 33, 33
  atRiskCutoff?: number; // Default: 40% (Marks below this trigger remediation flags)
  onTrackCutoff?: number; // Default: 70% (Marks at or above represent mastery)
  headTeacherName?: string; // প্রধান শিক্ষকের নাম (signature line on report cards)
  classTeacherName?: string; // শ্রেণি শিক্ষকের নাম
}

/** Local authentication user profile */
export interface LocalProfile {
  id: string; // UUID v4
  email: string; // Unique username or email
  fullName: string;
  role: UserRole;
  schoolId: string; // Foreign key matching School.id
  school?: School; // Denormalized for rapid context access
  createdAt: string; // ISO 8601
  updatedAt: string;
}

/** Student entity model */
export interface Student {
  id: string; // Stable composite key: `${classId}_${roll}`
  schoolId: string; // Secondary index for scope isolation
  classId: PrimaryClassId; // 1..5
  roll: number; // Unique integer per classId (1..100)
  name: string; // Bengali student full name
  guardian?: string; // পিতা / মাতা / অভিভাবকের নাম
  guardianPhone?: string; // Normalized Bangladeshi mobile number (01XXXXXXXXX)
  phone?: string;
  village?: string;
  address?: string;
  gender?: Gender;
  dob?: string; // YYYY-MM-DD
  bloodGroup?: string;
  religion?: string;
  admissionDate?: string;
  attendance?: number; // Percentage (0-100)
  /**
   * Term marks dictionary: subjectId -> numeric score.
   * INVARIANT: `null` represents unassessed/blank (NOT evaluated).
   * `0` represents a scored failure (0 marks).
   */
  marks: Record<string, number | null>;
  termMarks?: {
    term1?: Record<string, number | null>;
    term2?: Record<string, number | null>;
    term3?: Record<string, number | null>;
  };
}

/** Multi-phase FLN rubric assessment record */
export interface FLNPhaseRecord {
  id: string; // Composite: `${classId}_${roll}_${phase}_${subject}`
  schoolId: string;
  studentId: string;
  classId: PrimaryClassId;
  roll: number;
  phase: FLNPhase;
  subject: FLNSubject;
  scores: Record<string, number | null>; // Subskill key -> score (0..3 or percentage)
  updatedAt: string;
}
```

### 2.2 Dexie.js Versioned Database Migration Plan

The application uses **Dexie 4.x** with IndexedDB (`bejkhonda-school`). Historical releases experienced a critical architectural bug in versions 3–4 where `schoolId` was positioned as the first property in composite schema definitions, converting it into the primary key and collapsing entire tables (such as 106 student records into 1 single record).

#### Database Evolution & Migration Contract:

| Schema Version | Stores & Indices Definition | Purpose & Architectural Invariant |
|---|---|---|
| **v1 (Baseline)** | `school: "id"`, `gradingScale: "minPercent"`, `classes: "id"`, `students: "id, classId, roll, &[classId+roll]"`, `mtrRecords: "id, classId, studentId"` | Initial single-school offline schema. |
| **v2 (Safety)** | Stores from v1 + `snapshots: "++id, createdAt"` | Snapshot undo log for bulk edits and safety rolls. |
| **v3–v4 (Flawed)** | `schoolId` mistakenly placed first (`students: "schoolId, id, ..."`). | **CRITICAL FAILURE:** Collapsed 106 seeded students down to 1 row. |
| **v5 (Healed)** | Restored business primary keys: `students: "id, schoolId, classId, roll, &[classId+roll]"`, `classes: "id, schoolId"`, `gradingScale: "minPercent, schoolId"`, `snapshots: "++id, schoolId, createdAt"`, `users: "id, &email, schoolId"` | Healed PK collapse; preserved `schoolId` as secondary index. |
| **v6 (FLN)** | Stores from v5 + `flnPhases: "id, schoolId, classId, studentId, phase, subject"` | Support for Foundational Literacy & Numeracy multi-phase rubrics. |
| **v7 (Multi-User)** | Stores from v6 + `localProfiles: "++id, &email, schoolId"` | Local profile multi-role authentication. |
| **v8 (Planned)** | Stores from v7 + `printAudit: "++id, printedAt, type, classId, count"`, `syncJournal: "++id, timestamp, table, recordId, action"` | Audit log for bulk report-card/QR printing & offline synchronization journal. |

#### Invariant Migration Rules:
1. **Strict Immutability:** Never alter or delete existing `version(1)` through `version(7)` migration declarations in `src/db/schema.ts`.
2. **Additive Upgrades:** Future upgrades must chain via `.version(8)` and declare only added stores or updated secondary indexes.
3. **Runtime Self-Healing:** The bootstrapper in `src/main.tsx` triggers `seedDatabase()` which checks:
   ```typescript
   const isCorrupted = existing === 1 || studentCount === 1;
   ```
   If a client was corrupted by legacy v3/v4 IndexedDB states, the database runs an atomic clear-and-reseed transaction while safely preserving configured school metadata (`preserveSchool`).

### 2.3 Eliminating All `@typescript-eslint/no-explicit-any` Warnings

The codebase historically accumulated **104 `@typescript-eslint/no-explicit-any` warnings** due to incomplete auth type exports and loose typing around spreadsheet workbooks:

1. **Root Cause Analysis:**
   - `LocalProfile` was defined in `src/lib/localAuth.ts` but omitted from `src/types/index.ts`, prompting pages to cast `(profile as any)?.school?.id` or `(user as any)`.
   - `xlsx` SheetJS workbook cells used raw dynamic objects typed as `ws: any`.
   - JSON/CSV import boundary validators used `(obj: any)`.
   - Modal component inputs used `(s as any).field`.

2. **Remediation Strategy:**
   - Centralize `LocalProfile`, `LocalAuthUser`, and `UserRole` in `src/types/index.ts`.
   - Standardize `useAuth()` to return `{ user: LocalAuthUser | null; profile: LocalProfile | null }`.
   - Replace workbook cell indexing with a typed interface `WorksheetWithCells = Record<string, XLSX.CellObject>`.
   - Introduce type guards with `unknown` input: `function isImportPayload(data: unknown): data is BackupPayload`.
   - Configure ESLint rule `'@typescript-eslint/no-explicit-any': 'error'` to enforce zero runtime `any` regressions across production routes.

---

## 3. Pillar 2: Teacher Workflow Friction Analysis & Solutions

### 3.1 High-Velocity Marks Entry Console
* **Current Bottlenecks:** Primary school teachers entering term exam marks for 40–80 students per classroom experience high latency when using pointer/mouse-based input. Accidental clicks wipe values, and entering `0` vs leaving an input blank has inconsistent behavior.
* **Architecture Solution:**
  - **Spreadsheet Grid Model:** Implemented in `src/pages/DataEntryConsole.tsx` backed by `src/lib/spreadsheet.ts`.
  - **Keyboard Navigation Matrix:**
    - `Enter` / `Down Arrow`: Commits current cell, shifts focus to the same subject for the next student roll.
    - `Tab` / `Right Arrow`: Commits current cell, shifts focus to the next subject for the same student roll.
    - `Up Arrow` / `Shift+Enter`: Shifts focus to previous student roll.
    - `Escape`: Reverts uncommitted changes in the active cell.
  - **Distinction between Blank and Zero:**
    - Input `""` (Empty string) $\rightarrow$ `null` in DB (Unassessed; omitted from divisor in GPA calculations).
    - Input `"0"` $\rightarrow$ `0` in DB (Assessed; 0 marks obtained; factored into student average and results in Grade `F`).
  - **Autosave Engine:** 800ms debounce buffer with persistent row status badges: `idle` $\rightarrow$ `dirty` $\rightarrow$ `saving` $\rightarrow$ `saved` (with timestamp) or `error`. Automatic snapshot capture via `captureSnapshot()` prior to any bulk edit session.

### 3.2 FLN Rubric Entry (Foundational Literacy & Numeracy)
* **Current Bottlenecks:** Bangladesh DPE guidelines require assessing Class 1–5 students across three phases:
  - Phase 1: বেইজলাইন (Baseline — January)
  - Phase 2: মিডলাইন (Midline — July)
  - Phase 3: এন্ডলাইন (Endline — November)
  Across subtasks (Bangla: ধ্বনি, শব্দ, বাক্য, সাবলীলতা; Math: সংখ্যা জ্ঞান, যোগ, বিয়োগ, গুণ, ভাগ; English: Letters, Phonics, Sight Words). Teachers find switching across individual modals unworkable.
* **Architecture Solution:**
  - Implemented in `src/pages/FLNRubricEntry.tsx` and `src/lib/flnSkills.ts`.
  - **Matrix Layout:** Fixed student roster column (Roll + Name) with horizontal rubric score cells (0–3 competency levels).
  - **Batch Accelerators:**
    - "অনুপস্থিতদের ফাঁকা রাখুন" (Mark absent students as blank).
    - "পূর্ববর্তী প্রান্তিক থেকে কপি করুন" (Duplicate baseline marks into midline as working baseline).
    - "অসম্পূর্ণ ফিল্টার" (Filter view to show only students with incomplete assessments).

### 3.3 Student Roster Edits & Class Promotion
* **Current Bottlenecks:** Class transitions at year-end require shifting students from Class 1 to Class 2 without manual re-entry. In-term student transfers risk duplicate roll collisions.
* **Architecture Solution:**
  - IndexedDB compound unique constraint: `&[classId+roll]`.
  - `StudentFormModal` validates roll uniqueness before writing to Dexie. In the event of a collision, a descriptive Bengali error prompts: *"এই শ্রেণিতে রোল [X] ইতিমধ্যে [নাম]-এর জন্য নির্ধারিত রয়েছে"*.
  - Roster promotion utility to advance active student cohorts ($1 \rightarrow 2, 2 \rightarrow 3, 3 \rightarrow 4, 4 \rightarrow 5$) with marks reset while archiving academic history into the snapshot ledger.

### 3.4 Bulk A4 Report Card Printing (Duplex Parity)
* **Current Bottlenecks:** Rendering hundreds of report cards client-side can exhaust mobile browser memory. Incomplete CSS print directives cause cards to split awkwardly across page margins, generating blank trailing pages and wasted paper.
* **Architecture Solution:**
  - **Print CSS Specifications (`src/print.css`):**
    ```css
    @media print {
      @page {
        size: A4 portrait;
        margin: 10mm 12mm 10mm 12mm;
      }
      .report-card-container {
        page-break-after: always;
        break-after: page;
        break-inside: avoid;
        box-shadow: none !important;
        background: transparent !important;
      }
      .report-card-duplex-page {
        height: 277mm; /* Strict A4 inner print viewport */
        page-break-inside: avoid;
        break-inside: avoid;
      }
      .no-print, nav, header, footer, .bottom-nav {
        display: none !important;
      }
    }
    ```
  - **Duplex Layout:** Page 1 features School Crest, Student Bio, Academic Marksheet, GPA, Merit Position, and Attendance. Page 2 features FLN Competency Progress Spider/Bar, Behavioral Remarks, Signature Blocks (শ্রেণি শিক্ষক ও প্রধান শিক্ষক), and Verification QR Code.
  - **Batch Printing Queue:** Pure DOM streaming; pre-flight check validates missing marks before launching `window.print()`.

### 3.5 QR ID Card Sheet Printing
* **Architecture Solution (`src/pages/QrIds.tsx`):**
  - **3×3 Layout Grid:** Exactly 9 student ID cards per single A4 sheet.
  - **Cutting Guides:** Dotted borders (`border-dashed border-gray-300`) formatted specifically for manual paper cutters and laminating pouches.
  - **QR Code Content:** Compact URI payload encoding student verification details and deep-linking into offline record lookup:
    ```
    বেজখণ্ড সঃ প্রাঃ বিদ্যালয়
    নাম: আয়েশা খাতুন
    ক্লাস: তৃতীয় (3) | রোল: ০১
    ID: 3_1
    https://students-tracker.local/app/report-card?classId=3&studentId=3_1
    ```
  - **Async Generation Queue:** Generates QR Data URLs asynchronously with a concurrency throttle and canvas cleanup to prevent memory spikes on 2GB RAM devices.

### 3.6 Bengali Numeral Input Normalization (`০-৯` $\rightarrow$ `0-9`)
* **Current Bottlenecks:** Bengali teachers on mobile keyboards type numbers using Bengali digits (`০, ১, ২, ৩, ৪, ৫, ৬, ৭, ৮, ৯`). HTML5 `<input type="number">` discards non-ASCII digits, registering empty or `NaN`.
* **Architecture Solution (`src/lib/numerals.ts` & `src/components/NumericStepper.tsx`):**
  - High-performance lookup map normalizing Bengali Unicode block (`U+09E6` through `U+09EF`) to standard ASCII (`0-9`):
    ```typescript
    const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
    export function bnToEn(input: string): string {
      return input.replace(/[০-৯]/g, (char) => String(char.charCodeAt(0) - 0x09e6));
    }
    export function enToBn(input: string | number): string {
      return String(input).replace(/\d/g, (digit) => BN_DIGITS[Number(digit)]);
    }
    export function parseLocalizedNumber(raw: string | number | null | undefined): number | null {
      if (raw == null) return null;
      const text = String(raw).trim();
      if (!text) return null;
      const normalized = bnToEn(text);
      if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
      const value = Number(normalized);
      return Number.isFinite(value) ? value : null;
    }
    ```
  - Form inputs use `<input type="text" inputMode="decimal" />` with an `onChange` normalizer that accepts Bengali numerals seamlessly, internally storing validated numbers while displaying localized Bengali numerals.

---

## 4. Pillar 3: Performance & Bundle Budget (2GB RAM Android on 3G)

### 4.1 Bundle Splitting Architecture (`vite.config.ts`)

To ensure initial interactivity on weak mobile hardware, heavy dependencies are split into independent, isolated on-demand chunks via Rollup `manualChunks`:

```typescript
// vite.config.ts - Vendor Chunk Optimization
build: {
  rollupOptions: {
    output: {
      manualChunks(id) {
        if (!id.includes('node_modules')) return undefined;
        if (id.includes('recharts') || id.includes('/d3-') || id.includes('victory-vendor')) {
          return 'recharts';
        }
        if (id.includes('xlsx') || id.includes('codepage')) {
          return 'xlsx';
        }
        if (id.includes('qrcode')) {
          return 'qrcode';
        }
        if (id.includes('dexie')) {
          return 'dexie';
        }
        return 'vendor';
      }
    }
  }
}
```

### 4.2 Critical Asset Analysis

1. **`xlsx` (SheetJS):**
   - **Size:** ~430 KB minified raw (~130 KB gzip).
   - **Strategy:** Kept completely out of the critical boot path. Dynamically loaded via `await import("xlsx")` inside `src/lib/importXlsx.ts` and `src/pages/Import.tsx` only when a teacher explicitly visits the Excel Import route.
   - **Security:** 10MB file size cap, strict extension checks, and Prototype Pollution sanitization via `containsPollutedKeys()` during parsing.
2. **`recharts` & D3:**
   - **Size:** ~326 KB minified raw (~95 KB gzip).
   - **Strategy:** Used only in `Dashboard.tsx` and `SkillGapHeatmap.tsx`. All routes are lazy-loaded via `safeLazyImport()`, preventing chart rendering logic from delaying the core Marks Entry or Roster pages.
3. **`seed.json` & Baked-in Data Chunking:**
   - **Size:** `seed-*.js` produces ~582 KB raw (~65 KB gzip) in `dist/assets`.
   - **Risk:** If statically imported, 582 KB of JSON data would severely degrade Time to Interactive (TTI) on 2GB RAM phones over 3G networks.
   - **Strategy:** Dynamically imported inside `src/db/seedReal.ts`:
     ```typescript
     export async function seedRealData(): Promise<boolean> {
       const seed = (await import("../data/seed.json")).default;
       ...
     }
     ```
     This chunk is retrieved **only once** when the client browser initializes an empty IndexedDB database. Once seeded, it is never requested again.
4. **Font Loading & Typography:**
   - **Font:** Hind Siliguri (Bengali) + Inter (Latin/Numerals).
   - **Optimization:** Raw WOFF2 fonts were 90–108 KB. Glyphs were subsetted to core Bengali orthography and optimized to:
     - `HindSiliguri-Regular-opt.woff2`: **71.9 KB**
     - `HindSiliguri-Bold-opt.woff2`: **73.5 KB**
   - **Preloading:** Preloaded in `index.html` with `crossorigin`.
   - **CSS Policy:** `font-display: swap;` across all `@font-face` rules. Workbox caches all font assets in CacheStorage for immediate 0ms offline renders.

### 4.3 Constitutional Performance Budgets (`scripts/verify-bundle-budget.mjs`)

Enforced via automated build checks:
* **Initial Route JS (index + vendor):** Budget $\le 170$ KB gzip (Actual: **107.50 KB** $\rightarrow$ +62.50 KB headroom).
* **Global CSS:** Budget $\le 40$ KB gzip (Actual: **17.66 KB** $\rightarrow$ +22.34 KB headroom).
* **Preloaded Font Asset:** Budget $\le 80$ KB raw (Actual: **71.95 KB** $\rightarrow$ +8.05 KB headroom).
* **Cold Load 3G TTI:** $< 6.5\text{s}$; **Warm Load (PWA Cache):** $< 1.2\text{s}$.

---

## 5. Pillar 4: Reliability & Offline Observability

### 5.1 Route-Level React Error Boundaries
Application crashes must never leave teachers with a blank white screen:
1. **Top-Level ErrorBoundary (`src/components/ErrorBoundary.tsx`):**
   - Catches fatal application-level exceptions.
   - Offers self-healing recovery actions:
     - "পুনরায় লোড করুন" (Safe reload preserving IndexedDB).
     - "জরুরি ব্যাকআপ ডাউনলোড" (Emergency export dumping raw IndexedDB state to JSON file).
     - "ক্যাশ পরিষ্কার করুন" (Clear Service Worker cache without deleting user database).
2. **Per-Route Error Boundary (`lazyPage` in `src/App.tsx`):**
   - Each route is wrapped in an isolated `<ErrorBoundary><Suspense fallback={<PageLoader />}>`.
   - If an error occurs in `SkillGapHeatmap` or `ReportCard`, only that view crashes to an error card; navigation remains active, allowing teachers to switch back to `ClassRoster` or `DataEntryConsole`.

### 5.2 IndexedDB Quota & Persistence Monitoring (`src/lib/persistence.ts`)
* **Persistent Storage API:** Upon first boot, `requestPersistentStorage()` executes `navigator.storage.persist()`. This instructs Chromium/WebKit to exempt the app from eviction under low-disk-space scenarios.
* **Storage Quota Diagnostics:**
  - `storageStatus()` calculates disk usage via `navigator.storage.estimate()`.
  - Nudge triggers:
    - Usage $> 80\%$: Yellow warning banner in Settings.
    - Usage $> 90\%$: Persistent modal alert urging the teacher to export a backup and clear obsolete snapshots.
* **Health Check Probe:** `checkIndexedDBHealth()` opens and deletes an ephemeral test database to verify IndexedDB is not blocked by Private Browsing or corrupt disk sectors.

### 5.3 Backup Freshness Cadence & Automated Nudges (`src/lib/backup.ts`)
* **Freshness Engine:** Tracks last backup timestamp in local storage (`bejkhonda-last-backup`).
* **Cadence Rules:**
  - $0–6$ days: Fresh (Status: "আজকে ব্যাকআপ নেওয়া হয়েছে" or "[X] দিন আগে").
  - $\ge 7$ days: Stale (Status: "শেষ ব্যাকআপ ৭ দিন আগের"). Triggers an unobtrusive toast notification on the dashboard: *"সতর্কতা: ৭ দিন ধরে কোনো ব্যাকআপ নেওয়া হয়নি। আপনার ডেটা নিরাপদ রাখতে ব্যাকআপ ডাউনলোড করুন।"*
* **Export Formats:**
  - Standard JSON Backup (`.json`) with prototype-pollution prevention.
  - Encrypted Backup (`.enc.json`) using Web Crypto PBKDF2 (100,000 iterations) + AES-GCM (256-bit key) for sensitive student records.

### 5.4 Peer-to-Peer Data Transfer & Sync UX
Because rural schools operate without centralized internet servers:
* **Transfer Architecture:** Device-to-device synchronization is achieved via file exchange (JSON backup shared via Bluetooth, Nearby Share, local Wi-Fi, or USB OTG drives).
* **Safe Import Diff Engine (`src/lib/importDiff.ts`):**
  - Before applying any imported backup or Excel file, the engine calculates a non-destructive diff:
    - Added students count.
    - Updated marks count.
    - Duplicate roll warnings.
  - Teachers review the summary modal before clicking "প্রতিস্থাপন নিশ্চিত করুন" (Confirm overwrite).
  - An automatic rollback snapshot (`captureSnapshot`) is persisted immediately before executing `applyBackup()`.

---

## 6. Pillar 5: Prioritized Engineering Roadmap

```mermaid
flowchart TD
    P0["P0: Reliability & Core Types\n(Unblock Foundation)"] --> P1["P1: Teacher Productivity Engine\n(High-Frequency Workflows)"]
    P1 --> P2["P2: Flagship Polish, Print & A11y\n(Institutional Finish)"]
    P2 --> P3["P3: CI/CD Quality Gates & Release\n(Automated Verification)"]
    
    style P0 fill:#fee2e2,stroke:#ef4444,stroke-width:2px
    style P1 fill:#fef3c7,stroke:#f59e0b,stroke-width:2px
    style P2 fill:#d1fae5,stroke:#10b981,stroke-width:2px
    style P3 fill:#e0e7ff,stroke:#6366f1,stroke-width:2px
```

### P0 — Reliability & Type Foundation (Target: Immediate)
- [x] Consolidate `Student`, `School`, `LocalProfile`, `LocalAuthUser` in `src/types/index.ts`.
- [x] Eliminate all remaining `@typescript-eslint/no-explicit-any` warnings across production code (`src/pages/*`, `src/lib/*`, `src/components/*`).
- [x] Verify Dexie v5/v7 self-healing and index definitions in `src/db/schema.ts` and `src/db/seed.ts`.
- [x] Clean pass on `npm run typecheck` (`tsc --noEmit`).
- [x] Clean pass on `npm run lint:eslint` (`--max-warnings=0`).

### P1 — Teacher Productivity Engine (Target: Sprint 1)
- [x] Bidirectional Bengali numeral normalizer (`bnToEn` / `enToBn` / `parseLocalizedNumber`) across all inputs.
- [x] Keyboard navigation spreadsheet grid in `DataEntryConsole` (Enter, Tab, Arrow keys, 800ms autosave debounce).
- [x] Multi-phase FLN Rubric Entry matrix with batch absent/incomplete helpers in `FLNRubricEntry.tsx`.
- [x] Compound unique roll enforcement (`&[classId+roll]`) and student edit modal validation.
- [x] Core unit test suite passing $\ge 80\%$ statement coverage across `src/lib/**` (Current: 32 files, 248 tests passing, 82.1% coverage).

### P2 — Flagship Polish, Print Parity & Accessibility (Target: Sprint 2)
- [x] High-fidelity A4 duplex report card print styling (`src/print.css`) with zero page-split defects.
- [x] 3×3 A4 QR ID card grid layout with cutting guides and canvas cleanup in `QrIds.tsx`.
- [x] Storage quota monitoring card & 7-day backup freshness indicator in `Settings.tsx`.
- [x] Encrypted PBKDF2/AES-GCM backup export and import workflow.
- [x] Design token and contrast compliance (WCAG 2.1 AA certified via `verify:contrast`).

### P3 — CI/CD Release Gates & Automation (Target: Sprint 3)
- [x] Bundle budget verification gate (`npm run verify:budget`) enforcing Initial JS $\le 170$ KB, CSS $\le 40$ KB, Font $\le 80$ KB.
- [x] Design system lint gates (`verify:overflow`, `verify:text-overlap`, `lint:tokens`).
- [x] Automated E2E release gate test suite via Playwright (`tests/e2e/release-gate.spec.ts`, `accessibility.spec.ts`).
- [x] Offline Service Worker precaching validation with `vite-plugin-pwa` and Lighthouse CI.

---

## 7. Architectural Decisions & Open Questions

1. **Multi-Tenancy vs. Single-School Instance:**
   - *Decision:* Maintain single-school scope (`id = 'school'`) as default for local offline PWA installations. Retain `schoolId` secondary index on all stores to enable seamless future peer-sync without schema mutations.
2. **Heavy Vendor Strategy (`xlsx`):**
   - *Decision:* Retain SheetJS in on-demand dynamic chunk. Do not bundle into initial app shell. If bundle size needs further reduction in future, evaluate micro-CSV parser for simple roster imports while keeping XLSX for legacy spreadsheets.
3. **Seed Data Distribution:**
   - *Decision:* Keep `seed.json` as a dynamically imported module in `src/db/seedReal.ts`. The 582 KB bundle payload is fetched only during the initial cold boot database initialization, maintaining zero overhead on daily usage.

---

**Conclusion:** This blueprint establishes the technical foundation for `yusufdupsc1/students-tracker`. Adherence to these architectural boundaries ensures the application delivers unmatched reliability, speed, and ergonomics to primary school teachers across Bangladesh.
