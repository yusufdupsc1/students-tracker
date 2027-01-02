# Changelog

All notable changes to the Bejkhonda School Student Tracker are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [4.1.0] — 2027-01-02

### Added
- **Smart Outbox Priority Queue**: Dependency-ordered sync priority tiers (`school` → `classes`/`grading_scale` → `user` → `student` → `marks` → `attendance` → `fln`/`mtr` → `batch_import`) with strict per-`(entity, entityId)` FIFO preservation.
- **Poison-Pill & Security Invariant Gate**: Pre-flight local quarantine for cross-tenant `schoolId` mismatches, recursive prototype-pollution keys, and oversized (`> 512 KB`) payloads without tripping the circuit breaker.
- **SRE Sliding-Window Retry Budget**: 60-second sliding-window retry ratio cap (`25%`) with adaptive backoff in `syncService`.
- **Tamper-Evident Audit Hash Chain**: Pure Web Crypto SHA-256 hash chaining (`src/lib/auditIntegrity.ts`) with chain verification.
- **Atomic Design Letterhead**: Extracted reusable `OfficialPrintLetterhead` molecule for official DPE A4 print forms.

### Security
- Hardened `admin-user-sync` Supabase Edge Function with strict CORS origin allowlist, sliding-window IP rate limiting (`25 req/60s`), `64 KB` payload cap, prototype-pollution guard, and OWASP API headers.
- Added `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin` across both `vercel.json` and `nginx-security-headers.conf`.

## [4.0.5] — 2027-01-02

### Added
- Official Bangladesh Government DPE/PES A4 print layout for Monthly Stipend Returns.
- Standardized human-readable Student Display IDs (`C{class}_R{roll}`) on Transfer Certificates and Smart ID cards.
- Cross-device teacher-to-admin review queue and Central Admin multi-school governance cockpit.

## [1.5.1] — 2026-12-13

### Fixed

- **Dependency hardening:** pinned SheetJS `xlsx` to the patched 0.20.3 CDN tarball (registry 0.18.5 was vulnerable to GHSA-4r6h/GHSA-5pgg); updated `react-router`/`react-router-dom` 6.26 → 6.30.6 and applied non-breaking `npm audit fix` updates (30 → 21 advisories; remainder require major upgrades and are tracked in `SECURITY.md`).
- **Version consistency:** `package.json`, PWA manifest, and git tag now agree (`1.5.1`); previously the manifest hardcoded `2.1.0` while `package.json` said `1.4.1`.

### Changed

- **Service worker:** shell-only precache (13 entries, 29 KiB, was 75/~2.3 MB) with runtime CacheFirst for hashed chunks; prompt-style updates — a waiting SW no longer swaps chunks under an open data-entry session, and the Bengali update prompt defers while unsaved work exists.
- **Schema recovery:** unsupported-schema failure now offers a guided rescue backup (raw export of every store) followed by a confirmed wipe, replacing console instructions.
- **Print:** report-card styles target semantic `rc-*` classes instead of Tailwind utility combinations (two rules had silently stopped matching); `print.css` loads only on print-using routes.
- **FLN rubrics:** single source of truth in `src/domain/flnRubrics.ts` (domain values are authoritative); the divergent lib copy was removed.
- **CSP:** `connect-src` allows `https://*.supabase.co`/`wss://*.supabase.co` in both Vercel and nginx configs (parity-tested), unblocking the outbox sync transport in production.

## [1.4.0] — 2026-11-24

### Added

- **Production Release Gate & CI/CD Pipeline**:
  - Automated GitHub Actions release gate (`.github/workflows/ci.yml`) triggered on push and pull requests to `main`, `master`, and `develop`.
  - Continuous Integration pipeline running:
    1. `npm ci` — deterministic lockfile installation.
    2. `npm run lint` — Design system & token lint, contrast matrix verification, `eslint src --max-warnings=0`, and `tsc --noEmit`.
    3. Layout overflow, fluid reflow, and text overlap guards (`npm run verify:overflow`, `npm run verify:text-overlap`, `npm run lint:prettier`).
    4. `npm run test` — Vitest unit and integration suite enforcing ≥85% statement, branch, line, and function coverage on `src/lib/`.
    5. `npm run build` & bundle performance budget guard (`npm run verify:budget`).
    6. Playwright E2E test suite running against `vite preview` with automatic HTML trace artifacts uploaded on failure (`trace-artifacts`).
  - **Flagship Golden Journey E2E Spec (`tests/e2e/golden-journey.spec.ts`)**:
    - Complete teacher lifecycle verification from scratch: Teacher Signup → Add Class 1 Student → Edit Details → Mark Entry in Data Entry Console → FLN Diagnostic Rubric Scoring → Dashboard & Skill-Gap Heatmap Update → Report Card Screen & A4 Print Emulation → Plain JSON Backup Export → IndexedDB Wipe & Restore → Offline PWA Reload with Service Worker Verification.
  - **Exact 2-Page Report Card Print Hardening**:
    - Architected strict A4 print geometry in `src/print.css` (`height: 288mm !important; max-height: 288mm !important; overflow: hidden !important`) ensuring every report card prints to exactly 2 physical pages.
    - Page 1 (Front): Full scholastic academic evaluation, student metadata & rank, grade distribution, summary chips, co-scholastic/discipline evaluation, teacher observation, and official 3-party signatures.
    - Page 2 (Back): Full Foundational Literacy & Numeracy (FLN) diagnostic skill rubrics (Bangla, Math, English with 10 skills each = 30 skills), cutoff risk benchmarks, and authentication signatures.
    - Automated E2E verification in `tests/e2e/print-parity.spec.ts` guaranteeing 2 pages for single prints and exact $2N$ pages for whole-class batch printing ($N$ students $\times$ 2 pages).
  - **Typography & Professional Bilingual Font Stack Hardening**:
    - Self-hosted full 5 native weights of `Hind Siliguri` (Light 300, Regular 400, Medium 500, SemiBold 600, Bold 700 in WOFF2 format), preventing browser faux-bolding and matra smearing on medium/semibold weights.
    - Paired `Hind Siliguri` with `Inter` and modern system UI fonts (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI`, `Roboto`) for clean, crisp bilingual Bengali/English interfaces.
    - Added dedicated Tailwind and CSS utility classes: `.font-bangla`, `.font-english`, and `.font-bilingual`.
    - Hardened `src/print.css` to guarantee exact typographic parity between screen and paper print emulation.
    - Guaranteed 100% offline self-hosted fonts with zero external cloud CDN dependencies, eliminating layout shift (CLS = 0.000) and preventing font breakage under any network condition.
    - Enforced tabular numerals (`tabular-nums`, `tnum`) for academic calculations, marks, and roll numbers.
    - Added dedicated typography regression suite in `src/lib/typography.test.ts`.

- **Security, Privacy & Threat-Model Hardening**:
  - Brute-force throttling & progressive lockout backoff on login attempts (`src/lib/localAuth.ts`).
  - Session timeout (7-day max lifetime) and immediate invalidation across all devices on password modification.
  - Role-based admin guards on `/app/admin` with zero credential leakage in DOM, logs, or URLs.
  - Strict CSV/Excel formula-injection escaping (`=`, `+`, `-`, `@` characters safely prefixed) in `src/lib/importCsv.ts` and `src/lib/importXlsx.ts`.
  - Strict phone number sanitization and format validation (`validateBangladeshiPhone`) before opening `https://wa.me/...`.
  - Prototype pollution mitigation in `src/lib/sanitization.ts`.
  - Full security regression test suite in `src/lib/security.test.ts`.
  - 1:1 synchronization of CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy` across `vercel.json` and `nginx.conf`.

- **Flagship Engineering Squad Enhancements**:
  - Full primary curriculum alignment for Classes 3 and 4 with 6 active NCTB subjects (Bangla, English, Math, Science, BGS, Religion @ 70 full marks) in `DEFAULT_CLASSES` (`src/db/seed.ts`), matching Class 5 and real national standards.
  - Omnipresent Dark Mode with `<DarkModeToggle />` on desktop topbar and mobile more-sheet.
  - Full 5-class support in `SkillGapHeatmap.tsx` and `MtrTracking.tsx`.
  - Unit test coverage exceeding 85% on `src/lib/`.
  - Bengali UX polish and typographic spacing refinements.

### Changed

- `X-Frame-Options` aligned to `DENY` in both `vercel.json` and `nginx.conf` (was `SAMEORIGIN` in nginx)
- Added `Strict-Transport-Security`, `Permissions-Policy`, `X-Robots-Tag` headers to `nginx.conf`
- Removed hardcoded admin password from `AdminDashboard.tsx` DOM (credential leakage fix)
- `lint` script now runs `tsc --noEmit`; `lint:eslint` used for ESLint with `--max-warnings=0` in CI

### Fixed

- Last `no-explicit-any` ESLint warning in `spreadsheet.test.ts`
- Prettier formatting across all source files

### Security

- Hardcoded admin password `19191919` no longer displayed in plain text
- Prototype pollution defense on CSV/Excel ingestion (scrubs `__proto__`, `constructor`, `prototype`)
- WebCrypto PBKDF2 (100,000 iterations) + AES-GCM (256-bit) client-side encryption for backups
- CSP `frame-ancestors 'none'`, anti-clickjacking, strict referrer policy

## [1.3.0] — 2026-09-20

### Added

- Offline-first PWA with IndexedDB (Dexie) storage — zero backend dependency
- Multi-term grading engine (৩ প্রান্তিক + বার্ষিক) with official Policy A pass-fail logic
- Bengali-first UI with Hind Siliguri / Nikosh Ban typography
- Batch A4 report card printing with school header, EIIN, signature blocks
- 3×3 QR ID card sheets per A4 page
- Encrypted backup (`.enc.json`) with PBKDF2 + AES-GCM
- Backup freshness SLA (7-day warning)
- WCAG 2.1 AA accessibility (skip links, ARIA labels, focus traps, 44px touch targets)
- 106-student seeded dataset from `BGPS_Result_System.xlsx`

### Changed

- Migrated from Hind Siliguri primary font to Nikosh Ban
- Made all typography fluid with `clamp()` for cross-device scaling
- Modernized bottom navigation with glassmorphism pill design

## [1.2.0] — 2026-08-15

### Added

- FLN Command Center dashboard
- Skill-Gap Heatmap with remedial intervention lists
- Teacher Data Entry Console with spreadsheet-style keyboard navigation
- WhatsApp guardian communication with consent guardrails

## [1.1.0] — 2026-07-20

### Added

- Multi-school data isolation
- Role-based access control (admin/teacher/viewer)
- Local authentication with SHA-256 password hashing

## [1.0.0] — 2026-06-01

### Added

- Initial release — offline-first student result tracking for Classes 1–5
- Class roster, marks entry, report cards, and basic backup/restore
