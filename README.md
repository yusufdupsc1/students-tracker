# Bejkhonda School — Offline-First Result & Tracking PWA

[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646cff?logo=vite)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38bdf8?logo=tailwindcss)](https://tailwindcss.com/)
[![Dexie](https://img.shields.io/badge/Dexie-4.0-ff6b6b?logo=sqlite)](https://dexie.org/)
[![Live Demo](https://img.shields.io/badge/Demo-Live_PWA-006A4E?logo=vercel&logoColor=white)](https://students-tracker-gps.vercel.app)
[![PWA](https://img.shields.io/badge/PWA-Ready-5a0fc8)](https://web.dev/progressive-web-apps/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **Offline-first Progressive Web App for student result management, progress tracking, and school administration. Zero backend. Zero cloud dependency. Full privacy.**

**Bejkhonda Government Primary School** needed a modern replacement for their Excel-based result tracking system. This PWA delivers a complete school management solution that works fully offline, persists data in the browser, and can be deployed anywhere — no server required.

---

## 🎯 Why This Project Matters

| Problem                                              | Solution                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| Schools in low-connectivity areas need digital tools | **Offline-first PWA** — works without internet after first load       |
| Student data privacy concerns                        | **Client-side only** — all data in IndexedDB, never leaves the device |
| Excel sheets are error-prone and hard to maintain    | **Bulk import from .xlsx** with validation, preview, and undo         |
| No budget for servers or hosting                     | **Zero infrastructure cost** — deploy to Vercel/Netlify for free      |
| Teachers need print-ready report cards               | **Professional print layout** with batch printing support             |

---

## ✨ Key Features

### Cutting-Edge Features & v9 A4 Matrix

- 🇧🇩 **Bangladesh Flag Themed FLN Live Cockpit** (`/app/fln`) — Real-time Foundational Literacy & Numeracy (FLN) monitoring cockpit featuring a bottle-green animated gradient mesh (`#006a4e`), a radiant crimson red sun gauge (`#f42a41`), and 0ms client-side aggregation across 1,269 diagnostic records.
- 🎯 **Pedagogical Skill-Gap Heatmap & Remedial Action Matrix** (`/app/skill-gap`) — Micro-competency matrix tracking 14 specific skills across Bangla, Math, and English (Phonics, CWPM Fluency, Number Identification, 4 Basic Math Rules) with an interactive risk cutoff slider and 1-click printable remedial intervention lists.
- 📋 **Teacher Data Entry Console & Progress Cockpit** (`/app/data-entry`) — Centralized command center providing completion tracking across all 5 classes, with actionable `Done` / `In Progress` / `Pending` status badges and instant table navigation.
- 📲 **Royal Academic Report Card & 1-Click WhatsApp Alert** (`/app/report-card`) — A4 Royal Convent single-page print format with official grading policy, intelligent Bengali auto-remarks, and 1-click parent alert generation with authentic Bengali numerals and direct WhatsApp integration (`https://wa.me/...`).
- 📑 **Multi-Term Academic Engine & Weighted Annual Summary** — Schema v6 multi-term grading (`১ম প্রান্তিক`, `২য় প্রান্তিক`, `৩য় প্রান্তিক`, `বার্ষিক সারাংশ`) with official Policy A pass-fail logic and configurable term weightings (34%/33%/33%).
- 🎨 **Royal Academic Logo & Zero-Dependency Vector Suite** — Bespoke vector brand identity (`AppLogoMark`, `AppLogo`), matching browser favicon, and 35+ theme-harmonized SVG icons eliminating all platform-dependent unicode glyphs.

### Core Functionality

- 📊 **Dashboard** — Real-time class performance analytics with Recharts visualizations
- 👥 **Class Roster** — Full CRUD for students with roll numbers, marks, attendance, auto-grading
- 📝 **Result Cards** — Print-ready individual/batch report cards with official formatting
- 📈 **Progress Tracking (MTR)** — Longitudinal competency monitoring (Baseline, Midline, Endline)
- 🔍 **Smart Search** — Cross-class search by name, roll, guardian, or village with keyboard shortcuts (`Cmd+K`)
- 📥 **Import/Export** — Bulk Excel import + JSON backup/restore with validation
- ⚙️ **Settings** — Configure school info, grading scale, per-class subjects
- 📱 **PWA** — Install on any device, works fully offline with service worker precaching
- 🔒 **Privacy-first** — No tracking, no cookies, no external API calls

### Technical Excellence

- **Type-safe** — Full TypeScript coverage with strict mode (0 errors across entire codebase)
- **Tested** — 101 automated Vitest unit/integration tests across 13 test suites + 44 Playwright E2E & WCAG 2.1 AA audits across Desktop & Mobile viewports with a 1-command release gate (`npm run gate`)
- **CI/CD** — GitHub Actions pipeline with typecheck → test → build → deploy
- **Dockerized** — Multi-stage Docker build, ~20 MB production image
- **Accessible** — WCAG 2.1 AA compliant (skip links, ARIA labels, touch targets)
- **Performant** — Code splitting, lazy loading, optimized bundle size (~15s production build)
- **Resilient** — Error boundaries, snapshot-based undo system, persistent storage
- **Data Protection** — PBKDF2 + AES-GCM 256-bit client-side encrypted backup with SLA monitoring

---

## 🛠 Tech Stack & Architecture Decisions

### Frontend Stack

| Technology       | Version | Why                                                        |
| ---------------- | ------- | ---------------------------------------------------------- |
| **React**        | 18.3    | Component architecture, hooks, Suspense for code splitting |
| **TypeScript**   | 5.5     | Type safety, IDE support, fewer runtime errors             |
| **Vite**         | 5.4     | Lightning-fast HMR, optimized production builds            |
| **Tailwind CSS** | 3.4     | Utility-first styling, glassmorphism design system         |
| **Recharts**     | 2.12    | Declarative charting, responsive by default                |
| **SheetJS**      | 0.18    | Excel parsing with validation and normalization            |

### Data Layer

| Technology    | Purpose                                                  |
| ------------- | -------------------------------------------------------- |
| **Dexie.js**  | IndexedDB wrapper with reactive queries (`useLiveQuery`) |
| **IndexedDB** | Browser-native, origin-scoped, persists across sessions  |
| **Workbox**   | Service worker precaching for offline-first PWA          |

### DevOps & Deployment

| Tool               | Purpose                                            |
| ------------------ | -------------------------------------------------- |
| **GitHub Actions** | CI/CD pipeline (typecheck → test → build → deploy) |
| **Vercel**         | Serverless deployment with edge caching            |
| **Docker**         | Multi-stage containerization for self-hosting      |
| **Nginx**          | Production web server with security headers        |

### Architecture Highlights

```
┌──────────────────────────────────────────────────────────┐
│                    Browser (Client-Side)                  │
│                                                           │
│  ┌─────────────┐    ┌──────────────┐    ┌─────────────┐  │
│  │   React     │────▶│   Dexie.js   │────▶│  IndexedDB  │  │
│  │ Components  │    │  (ORM Layer) │    │  (Browser)  │  │
│  └─────────────┘    └──────────────┘    └─────────────┘  │
│         │                    │                         │   │
│         │                    ▼                         │   │
│         │           ┌──────────────┐                   │   │
│         │           │  Snapshot    │                   │   │
│         │           │  System      │                   │   │
│         │           │  (Auto-Backup)│                   │   │
│         │           └──────────────┘                   │   │
│         ▼                    ▼                         │   │
│  ┌─────────────┐    ┌──────────────┐                   │   │
│  │   Service   │    │   Import/    │                   │   │
│  │   Worker    │    │   Export     │                   │   │
│  │  (PWA)      │    │  (XLSX/JSON) │                   │   │
│  └─────────────┘    └──────────────┘                   │   │
└──────────────────────────────────────────────────────────┘
```

**Key architectural decisions:**

1. **No backend** — All state lives in IndexedDB. Zero server costs, zero latency, zero privacy concerns.
2. **Spreadsheet as canonical data source** — Excel files are the single source of truth; import replaces all data with full validation.
3. **Snapshot-based safety** — Before destructive operations, auto-snapshots capture DB state (keep last 5) for instant undo.
4. **Code splitting** — Route-level lazy loading + manual vendor chunks (React, Dexie, Recharts, XLSX) keep initial bundle under 5 KB.
5. **Offline-first PWA** — Service worker precaches all assets; works without network after first load.

---

## 📊 Performance & Quality Metrics

### Bundle Size (Production)

| Chunk                   | Size        | Gzipped     |
| ----------------------- | ----------- | ----------- |
| App shell (`index`)     | ~14 KB      | ~5 KB       |
| Vendor (React + Router) | ~152 KB     | ~49 KB      |
| Dexie (IndexedDB)       | ~98 KB      | ~33 KB      |
| Recharts                | ~299 KB     | ~77 KB      |
| XLSX (SheetJS)          | ~429 KB     | ~143 KB     |
| **Total**               | **~2.8 MB** | **~307 KB** |

### Build Performance

| Metric                   | Value                                                      |
| ------------------------ | ---------------------------------------------------------- |
| TypeScript check         | < 2s (strict mode, zero errors)                            |
| Unit & Integration tests | 64 tests across 11 suites in ~3s                           |
| Playwright E2E tests     | 18 tests across 2 suites (8 print parity + 10 smoke tests) |
| Total Automated Tests    | **82 automated tests (100% green)**                        |
| Production build         | ~9s (Vite + Workbox SW precache generation)                |
| PWA precache             | 44 assets, ~2.0 MB                                         |

### Quality Gates

- ✅ **TypeScript** — Strict mode, zero `any` types in business logic
- ✅ **Unit & Integration** — 64 tests covering calculations, Dexie persistence, snapshots, local auth, encrypted backups, and backup freshness SLA
- ✅ **E2E & Print Parity** — 18 Playwright browser tests covering signup, seeded rosters, print CSS parity, and smoke routes
- ✅ **Data Safety & Backup SLA** — Automated 7-day backup freshness tracker with non-intrusive warning pills across mobile and desktop
- ✅ **Security Hardening** — Prototype pollution defense (`__proto__`, `constructor` scrubbing) on CSV/Excel ingestion; WebCrypto PBKDF2 (100,000 iterations) + AES-GCM (256-bit) client-side encryption
- ✅ **Responsive UI Audit** — Automated headless audit ensuring 0px horizontal scroll blowout across all 12 routes on mobile (375px) and desktop (1280px)
- ✅ **CI/CD** — GitHub Actions pipeline runs verify + test on push/PR
- ✅ **Accessibility** — WCAG 2.1 AA (skip links, ARIA labels, 44px touch targets)

---

## 🚀 Quick Start

### Prerequisites

- Node.js ≥ 18
- npm ≥ 9

### Installation

```bash
# Clone the repository
git clone https://github.com/yusufdupsc1/students-tracker.git
cd students-tracker

# Install dependencies (uses exact versions from lockfile)
npm ci

# Start development server
npm run dev
# → http://localhost:5173
```

### Available Scripts

| Command                 | Description                                               |
| ----------------------- | --------------------------------------------------------- |
| `npm run dev`           | Start dev server with HMR                                 |
| `npm run build`         | Production build (typecheck + Vite)                       |
| `npm run preview`       | Preview production build locally                          |
| `npm run typecheck`     | TypeScript strict type checking (0 errors)                |
| `npm run test`          | Run 64 unit & integration tests (Vitest)                  |
| `npm run gate`          | **Full CI gate**: typecheck → lint → test → build → E2E   |
| `npm run e2e`           | Run Playwright E2E + golden journey + accessibility tests |
| `npm run test:print`    | Run 8 Playwright print-parity browser tests               |
| `npm run test:coverage` | Run tests with coverage thresholds enforced               |
| `npm run lint:prettier` | Prettier formatting check                                 |

### Verification

```bash
# Run the full verification suite (CI gate)
npm run gate

# Run Playwright E2E tests (smoke, navigation, accessibility, print parity, golden journey)
npx playwright test

# Run just the flagship golden journey
npx playwright test tests/e2e/golden-journey.spec.ts

# Run automated headless UI audit
npm run audit:ui
```

---

## 🏗 Project Structure

```
students-tracker/
├── .github/
│   └── workflows/
│       └── ci.yml              # GitHub Actions CI/CD (quality, Docker, Vercel deploy)
├── public/
│   ├── icons/                  # PWA icons (192px, 512px, maskable)
│   └── fonts/                  # Self-hosted Bengali font fallbacks
├── scripts/
│   └── seed-from-xlsx.mjs      # Spreadsheet → seed.json converter
├── src/
│   ├── assets/
│   │   └── fonts/              # Hind Siliguri (5 weights) + Noto Sans Bengali
│   ├── components/
│   │   ├── Layout.tsx          # Shell: sidebar (desktop) + bottom nav (mobile)
│   │   ├── ErrorBoundary.tsx   # Route-level error boundary with retry UI
│   │   └── PageLoader.tsx      # Loading spinner with Bengali text
│   ├── pages/
│   │   ├── Dashboard.tsx       # KPIs, class summary, Recharts visualizations
│   │   ├── ClassRoster.tsx     # Student list, marks entry, auto-grading
│   │   ├── ReportCard.tsx      # Print-ready individual/batch result cards
│   │   ├── MtrTracking.tsx     # Progress tracking (competency-based)
│   │   ├── StudentSearch.tsx   # Cross-class search with combined profile
│   │   ├── Import.tsx          # XLSX import + JSON backup/restore
│   │   └── Settings.tsx        # School info, grading scale, subjects
│   ├── lib/
│   │   ├── calculations.ts     # GPA lookup, averages, merit ranking, threshold
│   │   ├── importXlsx.ts       # SheetJS parsing, normalization, validation
│   │   ├── backup.ts           # JSON export/import with structure validation
│   │   └── persistence.ts      # IndexedDB persistent storage request
│   ├── db/
│   │   ├── schema.ts           # Dexie schema, migrations, reactive queries
│   │   ├── seed.ts             # Default seed data
│   │   └── seedReal.ts         # Real school data seed (106 students)
│   ├── types/
│   │   └── index.ts            # TypeScript interfaces for all domain models
│   ├── hooks/
│   │   └── useDebouncedCallback.ts
│   ├── index.css               # Tailwind + @font-face + glassmorphism utilities
│   ├── print.css               # Print-specific styles (report cards)
│   └── main.tsx                # App entry point with PWA registration
├── docs/
│   ├── architecture.md          # System design, data flow, performance
│   ├── api.md                   # Import/export formats, schema, validation
│   └── deployment.md            # Vercel, Docker, Netlify, GitHub Pages
├── .env.example                 # Environment variable template
├── .gitignore
├── docker-compose.yml           # One-command Docker deployment
├── Dockerfile                   # Multi-stage production image (Node → Nginx)
├── LICENSE                      # MIT License
├── nginx.conf                   # Production Nginx with security headers
├── package.json
├── tailwind.config.js
├── tsconfig.json
├── vercel.json                  # Vercel SPA routing + security headers
└── README.md
```

---

## 🚢 Deployment

### Vercel (Recommended — Zero Config)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/yusufdupsc1/students-tracker)

1. Push to GitHub
2. Import repo in [Vercel](https://vercel.com/new)
3. Deploy — auto-detects Vite, zero configuration needed

**CI/CD:** Push to `main` branch triggers automatic deployment via GitHub Actions.

### Docker

```bash
# Build (~20 MB production image)
docker build -t students-tracker .

# Run
docker run -p 3000:80 students-tracker
# → http://localhost:3000
```

### Docker Compose

```bash
docker compose up -d
docker compose logs -f
```

Includes healthcheck, restart policy, and Nginx with security headers.

### Other Platforms

- **Netlify** — Build command: `npm run build`, Publish: `dist`
- **GitHub Pages** — Add `base: '/students-tracker/'` to Vite config
- **AWS S3 + CloudFront** — Upload `dist/`, configure SPA fallback
- **Any static host** — `npm run build`, serve `dist/` with any web server

See [docs/deployment.md](docs/deployment.md) for detailed guides.

---

## 🧪 Testing Strategy

### 1. Unit & Integration Tests (Vitest)

```bash
npm run test
```

**Coverage (63 tests across 11 suites):**

- Calculation logic (averages, GPA lookup, merit ranking, subject grading)
- Threshold rules (pass/fail/incomplete status determination)
- Local authentication flow & scoped multi-school data isolation
- Dexie persistence & snapshot recovery mechanisms
- JSON/XLSX import normalization and encrypted backup roundtripping

### 2. End-to-End & Print Parity Tests (Playwright)

```bash
npm run test:print
```

**E2E Coverage (8 tests across Desktop & Mobile Chrome):**

- Real browser signup flow with IndexedDB seeding
- Dashboard metric rendering & active class derivation
- Roster rendering with zero infinite loading state
- Report card generation and print media CSS rules (verifying navigation/footer controls hidden in `@media print`)
- Session logout and route guards

### 3. Automated Headless UI Inspection Audit

```bash
npm run audit:ui
```

Automated browser crawler inspecting all 12 application routes in both mobile (375×667) and desktop (1280×800) viewports to enforce **0px horizontal scroll blowout** across every page.

### Quality Gates (CI/CD)

Every push/PR runs the **Release Gate** in `.github/workflows/ci.yml`:

| Step | Command                                   | Purpose                                         |
| ---- | ----------------------------------------- | ----------------------------------------------- |
| 1    | `npm ci`                                  | Clean install from lockfile (reproducible)      |
| 2    | `npm run typecheck`                       | TypeScript strict mode — 0 errors               |
| 3    | `npm run lint:eslint -- --max-warnings=0` | ESLint — 0 errors, 0 warnings                   |
| 4    | `npm run lint:prettier`                   | Prettier formatting check                       |
| 5    | `npm run test:coverage`                   | Vitest — coverage thresholds enforced           |
| 6    | `npm run build`                           | Production Vite build + PWA Service Worker      |
| 7    | `npm run e2e`                             | Playwright E2E + golden journey + accessibility |
| 8    | Lighthouse CI                             | Performance audit on preview server             |

On failure, Playwright HTML traces and screenshots are uploaded as workflow artifacts.

#### Local Release Gate

```bash
# Run the complete gate locally before pushing
npm run lint:eslint -- --max-warnings=0 && \
npm run lint:prettier && \
npm run test:coverage && \
npm run build && \
npx playwright test

# Or use the convenience alias
npm run gate
```

### Golden Journey E2E (Flagship Golden Path)

`tests/e2e/golden-journey.spec.ts` covers the complete teacher workflow:

1. **Sign up** — new admin account at `/signup`
2. **Add student** — roster CRUD at `/app/roster`
3. **Enter term marks + FLN rubric** — `/app/data-entry` + `/app/fln-entry`
4. **Verify Dashboard / Heatmap** — `/app/dashboard` + `/app/skill-gap`
5. **Report Card (screen + print)** — `/app/report-card` with `@media print`
6. **Export JSON backup** — `/app/import`
7. **Factory reset wipe & restore** — Settings → Danger Zone
8. **Offline reload** — service worker cache preserves all records

```bash
npx playwright test tests/e2e/golden-journey.spec.ts
```

### Troubleshooting for Teachers & Developers

| Symptom                           | Cause                                         | Fix                                                         |
| --------------------------------- | --------------------------------------------- | ----------------------------------------------------------- |
| Login fails with correct password | Session expired (>7 days) or password changed | Clear `bejkhonda-session` from localStorage, re-login       |
| Data missing after browser clear  | IndexedDB wiped by "Clear site data"          | Restore from `.enc.json` backup at `/app/import`            |
| Horizontal scroll on mobile       | Unfixed layout regression                     | Run `npm run audit:ui` to identify offending route          |
| Report card spills to 2nd page    | Print margins too wide                        | Verify `@page { size: A4; margin: 8mm }` in `src/print.css` |
| PWA update not appearing          | Service worker cached old version             | Click "আপডেট করুন" toast or hard-refresh (Ctrl+Shift+R)      |
| Import file too large (>10 MB)    | `MAX_IMPORT_SIZE_BYTES` guard                 | Split file or reduce image assets before import             |
| WhatsApp button disabled          | No guardian consent or invalid phone          | Check consent box + valid Bangladeshi mobile (013-019)      |

---

## 🔒 Security & Privacy

| Concern            | Mitigation                                                         |
| ------------------ | ------------------------------------------------------------------ |
| Data exfiltration  | **No external API calls** — zero network requests after first load |
| Tracking           | **No cookies, no analytics, no telemetry**                         |
| XSS                | React JSX escaping + no `dangerouslySetInnerHTML`                  |
| IndexedDB security | Origin-scoped, no cross-origin access                              |
| Service worker     | Serves only local assets, no remote code execution                 |
| Backup files       | Plain JSON, user-controlled, no cloud sync                         |

---

## 📊 Browser Support

| Browser        | Minimum Version |
| -------------- | --------------- |
| Chrome / Edge  | 90+             |
| Firefox        | 88+             |
| Safari         | 14+             |
| iOS Safari     | 14+             |
| Android Chrome | 90+             |

**PWA Requirements:**

- HTTPS required for service worker (except `localhost`)
- IndexedDB support (all modern browsers)
- `font-display: swap` for instant text rendering

---

## 🤝 Contributing

We follow [Conventional Commits](https://www.conventionalcommits.org/) for clear history and automated changelogs.

```bash
# 1. Fork and clone
git clone https://github.com/yourusername/students-tracker.git
cd students-tracker

# 2. Create a feature branch
git checkout -b feat/amazing-feature

# 3. Install and verify
npm ci
npm run verify

# 4. Commit with conventional format
git commit -m "feat(roster): add bulk marks entry for class roster"

# 5. Push and open PR
git push origin feat/amazing-feature
```

### Commit Convention

| Type       | Description   | Example                                                 |
| ---------- | ------------- | ------------------------------------------------------- |
| `feat`     | New feature   | `feat(search): add cross-class student search`          |
| `fix`      | Bug fix       | `fix(import): prevent MTR data loss during xlsx import` |
| `docs`     | Documentation | `docs(readme): add deployment guide for Vercel`         |
| `refactor` | Code change   | `refactor(calculations): extract merit ranking logic`   |
| `test`     | Tests         | `test(calculations): add edge case for empty scale`     |
| `chore`    | Maintenance   | `chore(deps): upgrade Vite to 5.4`                      |

See [CONTRIBUTING.md](CONTRIBUTING.md) for detailed guidelines.

---

## 🧠 Senior Staff / Principal Engineering Architecture & Tradeoffs (Case Study)

This project was engineered to solve real institutional constraints in low-connectivity, emerging-market environments without compromising security, speed, or UX. Below is the decision framework:

### 1. Storage Architecture: IndexedDB (Dexie) vs. SQLite in WASM vs. Cloud Database

- **The Dilemma**: Should an offline school app run a cloud database (Postgres/Supabase), SQLite compiled to WASM via OPFS, or browser-native IndexedDB?
- **Tradeoff Analysis**:
  - _Cloud DB (Supabase/Firebase)_: Failed the non-negotiable zero-connectivity mandate. Schools in rural Bangladesh cannot rely on uninterrupted 4G/LTE.
  - _SQLite WASM_: Offers relational SQL power, but carries a heavy WASM download tax (~1.5–2.5 MB) and high initialization latency on budget Android phones (common among teachers).
- **The Decision**: **IndexedDB with Dexie.js**. Native browser support, zero initialization latency, sub-10ms query times, and full reactive hook integration (`useLiveQuery`). All 106 student records and thousands of competency marks load instantly on cold start.

### 2. Print Parity: Sub-Millimeter Single-Page A4 Engine

- **The Dilemma**: Web-to-print frequently breaks onto a blank second page due to fluid flex layouts, box-model overflows, and browser header/footer insertions.
- **Tradeoff Analysis**:
  - _PDF Generation Libraries (jsPDF/html2canvas)_: Bloats the client bundle by ~400 KB and rasterizes Bengali fonts into blurry bitmap images.
- **The Decision**: **Pure `@media print` CSS engine**. We established strict dimensional constraints (`size: A4 portrait; margin: 8mm`), silenced background noise, suppressed interactive controls, and clamped typography leading. Every single student card renders with crisp native vectors and prints on exactly one physical A4 sheet. Verified via automated Playwright headless print tests.

### 3. Zero-Trust Spreadsheet Ingestion & Prototype Defense

- **The Dilemma**: Ingesting messy Excel sheets (`.xlsx`) uploaded by different teachers poses data corruption and prototype pollution vulnerabilities.
- **The Decision**: Built a dual-stage ingestion pipeline with explicit sanitization:
  - Strips `__proto__`, `constructor`, and `prototype` keys during workbook parsing.
  - Normalizes class names, fuzzy-matches Bengali subject aliases, and parses compound geographic strings (`Village / PO / Upazila / District`).
  - Automatically captures an atomic database snapshot prior to commit, enabling single-click rollback.

### 4. Client-Side Cryptographic Data Portability & Freshness SLA

- **The Dilemma**: Without a central server, device loss or browser cache purging means total data loss unless teachers manually back up.
- **The Decision**:
  - **Military-Grade Local Encryption**: Utilizes native `crypto.subtle` with PBKDF2 (100,000 iterations) + AES-GCM (256-bit) to produce password-protected `.enc` backups that teachers can safely share over WhatsApp/email.
  - **Backup Freshness SLA**: Tracks elapsed days since last backup (`students_tracker_last_backup_at`). Displays an automated non-intrusive warning badge on the dashboard when data is > 7 days old, turning backup discipline into an operational habit.

---

## 📄 License

MIT — free to use for schools, projects, or as a template.

See [LICENSE](LICENSE) for details.

---

## 🙏 Acknowledgments

- [Hind Siliguri](https://fonts.google.com/specimen/Hind+Siliguri) — Bengali/Latin typeface by Indian Type Foundry
- [Noto Sans Bengali](https://fonts.google.com/noto/specimen/Noto+Sans+Bengali) — Bengali fallback by Google
- Built with [Vite](https://vitejs.dev/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), and [Dexie](https://dexie.org/)

---

## 📞 Contact

**Bejkhonda Government Primary School**  
বেজখণ্ড সঃ প্রাঃ vidyaloy — বেজখণ্ড, বাংলাদেশ

For questions about this project, open an issue on GitHub.
