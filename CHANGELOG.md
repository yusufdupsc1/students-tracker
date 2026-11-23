# Changelog

All notable changes to the Bejkhonda School Student Tracker are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Flagship 5-Member Engineering Squad Enhancements**:
  - **Core Systems & Curriculum**: Full primary curriculum alignment for Classes 3 and 4 with 6 active NCTB subjects (Bangla, English, Math, Science, BGS, Religion @ 70 full marks) in `DEFAULT_CLASSES` (`src/db/seed.ts`), matching Class 5 and real national standards.
  - **Omnipresent Dark Mode**: Added `<DarkModeToggle />` directly to the desktop topbar (next to `CommandPalette`) and mobile more-sheet for 1-click day/night mode switching anywhere in the app.
  - **Pedagogical Skill-Gap Matrix**: Full 5-class support (Classes 1–5) in `SkillGapHeatmap.tsx`, enabling foundational competency and remedial tracking across all primary grades.
  - **Government MTR Longitudinal Matrix**: Full 5-class competency tracking in `MtrTracking.tsx` across Bangla reading, 4 basic math operations, and English reading.
  - **Typography & Font Optimization**: Cleaned orphaned `@font-face` definitions in `src/index.css` and added self-hosted `Noto Sans Bengali` fallback, achieving 0 build warnings.
  - **Unit Test Coverage**: Added `src/lib/classes.test.ts` for 100% coverage on class helpers, and expanded `seed.test.ts` and `flnSkills.test.ts` to assert all 5 classes and 6-subject configurations.
  - **Bengali UX Polish**: Corrected Bengali typo in backup alert ("ব্যাকাশ" → "ব্যাকআপ").

- GitHub Actions release gate (`.github/workflows/ci.yml`) — lint with `--max-warnings=0`, test coverage thresholds, production build, Playwright E2E, Lighthouse CI, HTML trace artifacts on failure
- Flagship golden journey E2E spec (`tests/e2e/golden-journey.spec.ts`) — full teacher workflow: signup → student → marks → FLN → dashboard → report card → backup → wipe → offline
- Brute-force login throttling with exponential backoff lockout (`src/lib/localAuth.ts`)
- Session expiry (7-day max age) with automatic cleanup of expired sessions
- Password change invalidation — clears all sessions, forces re-login
- Route-level admin guard (`requireAdmin`) for `/app/admin`
- Generic login errors to prevent email enumeration attacks
- CSV formula injection protection — fields starting with `=`, `+`, `-`, `@` prefixed with tab (`src/lib/importCsv.ts`)
- `escapeCsvField`, `recordFailedAttempt`, `isLockedOut`, `recordSuccessfulLogin` exported for testability
- `passwordChangedAt` field on `LocalUser` for session invalidation on password change
- `lastAuth` field on `LocalAuthUser` for session expiry tracking
- Security regression test suite (`src/lib/security.test.ts`) — 27 tests: open-redirect, CSV formula injection, XSS payloads, password hashing, brute-force, session expiry, role enforcement
- Dark mode parity — unified CSS custom property design tokens, custom `dm-*` override classes, dark mode for sidebar/topbar/buttons/tabs/bottom nav
- Accessibility improvements — Toast `aria-live="polite"` + `role="status"`, StudentFormModal focus trap + Escape + focus restoration, custom dark mode classes
- Touch target minimums (≥44×44px) on all buttons and tab pills
- Print cards stay light-paper even in dark mode (`@media print` overrides)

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
