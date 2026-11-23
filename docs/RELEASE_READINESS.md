# Student Tracker — Release Readiness Assessment & Operational Runbook

**Document Version:** 1.3.0  
**Target Release:** v1.3.0  
**Status:** RELEASE CANDIDATE (Pending Independent Verification)  
**Evaluation Date:** 2026-09-20  
**Authors:** QA Automation Lead, Engineering & Security Leads

---

## 1. Release Scope

Student Tracker v1.3.0 is an offline-first Progressive Web Application (PWA) designed for primary school teachers and headteachers in Bangladesh (starting with Bejkhonda GPS). It provides local offline tracking of student attendance, continuous formative assessments (FLN / Foundational Literacy & Numeracy), periodic summative marks, and official academic progress report cards.

### In-Scope Features

1. **Offline Local Data Storage:** 100% in-browser IndexedDB storage via Dexie; zero remote database dependency for day-to-day academic operations.
2. **Deterministic Academic Rules Engine:** Unified source of truth for academic year (2026 default), term configuration, term weights (34% / 33% / 33%), 8-tier national grading scale, and merit rank generation.
3. **Safe Demo Environment:** Fictional synthetic dataset isolated from operational school records, complete with persistent Bangla warning watermarks on-screen and on printed reports.
4. **Responsive Report Cards & Batch Printing:** Mobile-optimized views (320px–414px) and CSS paged media layout tailored for clean A4 printing without UI clutter.
5. **Guardian Communication Guardrails:** WhatsApp template message generator requiring explicit guardian consent, mobile number validation, message preview, and total suppression during demo mode.
6. **Data Safety & Recovery:** Primary encrypted backup (`.enc.json` using AES-GCM 256-bit PBKDF2), legacy plain JSON export with multi-stage warning modal, CSV roster import with transactional rollback on failure, and 7-day backup freshness alerting.
7. **Accessibility (WCAG 2.1 AA):** Bangla-first high-contrast palette, visible focus rings, bypass skip link, keyboard modal traps with Escape dismissal, and screen-reader accessible tables and live regions.
8. **Static Hosting Security:** Comprehensive Content Security Policy (CSP), anti-clickjacking frame headers, strict referrer policy, privacy `noindex` directives, and prototype-pollution sanitization.

---

## 2. Explicit Non-Goals

The following capabilities are deliberately **out of scope** for this release and must not be promised to users:

1. **Multi-User Server Synchronization:** This application does not sync data across devices over the cloud. Each computer or phone stores its own isolated database.
2. **Native SMS Carrier Gateways:** The app does not send telecom SMS directly. All communications are formatted for manual sending via the teacher's WhatsApp Web or mobile app.
3. **Hardware-Enforced Multi-Tenant Device Isolation:** In-browser accounts (admin/teacher/viewer) provide operational role separation within the app, but cannot prevent another person with physical access to the same OS browser profile from inspecting IndexedDB storage.
4. **Cloud-Based Automated Backups:** No data is transmitted to remote cloud servers. Backup preservation is entirely a local administrative duty.
5. **High-School / College Curriculum Support:** Subject weightings, GPA scales, and grade boundaries are modeled on the Directorate of Primary Education (DPE) guidelines and are not intended for secondary education (SSC/HSC).

---

## 3. Device-Security Assumptions & Operational Model

Because Student Tracker runs client-side in the browser, the integrity and confidentiality of student records depend on physical device hygiene:

| Security Domain                | Operational Requirement                                                                                                 | Failure Consequence                                                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **OS User Profiles**           | Each teacher or school office staff member must use a dedicated, password-protected operating system account.           | Other device users could open the browser and access IndexedDB data.                |
| **Full Disk Encryption (FDE)** | Enable BitLocker (Windows), FileVault (macOS), or LUKS (Linux). Mobile devices must have secure PIN/Biometrics enabled. | If a laptop or phone is lost or stolen, raw storage could be extracted offline.     |
| **Auto-Screen Lock**           | Configure screen timeout to 2–5 minutes of inactivity with password on wake.                                            | Unauthorized students or visitors could view or edit marks on an unattended device. |
| **Browser Isolation**          | Do not install unverified browser extensions. Maintain an up-to-date modern browser (Chromium, Firefox, or Safari).     | Malicious extensions can read webpage DOM and browser storage.                      |
| **Shared Computer Policy**     | Never use public cyber café computers or shared family browsers without a dedicated guest/school profile.               | Browser cache or IndexedDB files may remain on the public terminal.                 |

---

## 4. Mandatory Backup Duty (স্কুল ব্যাকআপ দায়িত্ব)

Because student records reside strictly in the device's browser:

- **Duty Cycle:** The designated headteacher or data operator **must** export an encrypted backup (`.enc.json`) at least once every week during term time, and immediately following:
  1. Completion of term examination mark entry.
  2. Bulk CSV or student roster updates.
  3. Any device operating system update or browser maintenance.
- **Storage Redundancy:** Store the encrypted backup on a physical USB flash drive kept in the school office safe or in a password-protected administrative cloud folder (e.g., school Google Drive).
- **Password Hygiene:** The backup encryption password must be documented securely in the school's confidential administrative register. Without the password, data cannot be recovered.

---

## 5. Deployment Steps (Production Release)

### Pre-Deployment Verification

```bash
# 1. Verify clean git working tree
git status

# 2. Execute automated release gate (typecheck, lint, test, coverage, build, E2E)
npm run lint:eslint -- --max-warnings=0
npm run lint:prettier
npm run test:coverage
npm run build

# 3. Run full E2E suite (includes golden journey + accessibility)
npx playwright test

# 4. Run just the flagship golden journey
npx playwright test tests/e2e/golden-journey.spec.ts
```

### Static Hosting Deployment (Vercel / Cloudflare Pages / Static Nginx)

1. **Build Artifact Generation:**
   ```bash
   npm run build
   ```
   Ensures fresh xlsx seed compilation, TypeScript typechecking, CSS bundling, and PWA service-worker precache generation in `dist/`.
2. **Verify Security Headers Configuration:**
   Inspect `vercel.json` to confirm:
   - `Content-Security-Policy`: Restricts scripts, styles, and workers to `'self'` and `'wasm-unsafe-eval'`.
   - `X-Frame-Options: DENY`: Prevents iframe clickjacking.
   - `X-Content-Type-Options: nosniff`: Prevents MIME-type sniffing.
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy`: camera, microphone, geolocation, payment, usb disabled.
   - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`: Enforces HTTPS.
   - `X-Robots-Tag: noindex, nofollow, noarchive`: Prevents search crawler indexing of administrative routes (`/app`, `/login`, `/signup`).
3. **Deploy Build Directory:**
   ```bash
   # For Vercel CLI deployments:
   vercel --prod
   ```

---

## 6. Rollback Plan

If an unexpected critical defect is discovered in production post-deployment:

1. **Immediate CDN Rollback:** Revert to the previous production deployment hash in Vercel / hosting dashboard (instant zero-downtime revert).
2. **PWA Cache Invalidation:**
   - In `src/lib/factoryReset.ts`, bump `APP_VERSION` (e.g., `1.3.1-hotfix`).
   - When users open the app with network access, the service worker detects the new build manifest and presents the banner: **"নতুন আপডেট পাওয়া গেছে। আপডেট করুন (Reload to Update)"**.
3. **Data Protection During Rollback:**
   - Because database schema migrations in Dexie (`db.version(...)`) are strictly backwards-compatible and additive, rolling back frontend assets will **not** delete existing IndexedDB student records.
   - If an import caused bad data, restore the school's most recent verified `.enc.json` backup via `/app/import`.

---

## 7. Release Smoke Test Procedure (10-Minute Sanity Check)

After production deployment, perform the following verification in a clean private browsing window:

1. **Root Load & Privacy:**
   - Navigate to the root domain. Verify the landing page loads in Bangla.
   - Verify browser title matches expected format and no search engines index the app (`curl -I <url>` returns `X-Robots-Tag: noindex`).
2. **Demo Access & Watermark:**
   - Navigate to `/login` and click **"ডেমো দিয়ে প্রবেশ" (Login as Demo)**.
   - Verify the top banner displays: **"ডেমো — কাল্পনিক তথ্য (DEMO MODE — FICTIONAL DATA)"**.
3. **Report Card & Calculation:**
   - Navigate to `/app/report-card`.
   - Select Class 1, Roll 1. Verify student name is synthetic.
   - Verify marks, GPA, and letter grade are displayed with no `NaN` or errors.
4. **A4 Print Emulation:**
   - Press `Ctrl+P` (or `Cmd+P`).
   - Verify sidebar, topbar, bottom navigation, and action buttons disappear.
   - Verify report card fits within standard A4 margins.
5. **WhatsApp Guardrail Check:**
   - In Report Card, click **"অভিভাবক বার্তা (WhatsApp)"**.
   - Verify the button to send is disabled with warning: **"ডেমো মোডে পাঠানো নিষিদ্ধ"**.
6. **Encrypted Backup Export & Import:**
   - Navigate to `/app/import`.
   - Click **"এনক্রিপ্টেড ব্যাকআপ ডাউনলোড (.enc.json)"**, enter a test password (minimum 8 chars), and confirm file downloads.
7. **Offline Reload:**
   - Open DevTools > Network > select **Offline**.
   - Refresh the page (`F5`).
   - Verify the page loads seamlessly from the service worker cache with local database operational.
8. **Automated Golden Journey (CI):**
   - `npx playwright test tests/e2e/golden-journey.spec.ts` — full teacher workflow: signup → student → marks → FLN → dashboard → report card → backup → wipe → offline.

---

## 8. Known Limitations & Mitigations

1. **Browser Storage Eviction:**
   - _Limitation:_ If device disk space falls critically low (<10%), mobile browsers may evict non-persisted IndexedDB storage.
   - _Mitigation:_ The app requests `navigator.storage.persist()` on launch, displays a green persistence badge, and surfaces a warning if storage is volatile.
2. **Print Driver Variations:**
   - _Limitation:_ Different printer drivers or OS print dialogs may apply default margins that shift content.
   - _Mitigation:_ Report card CSS explicitly specifies `@page { size: A4 portrait; margin: 8mm; }` and uses compact container queries to avoid multi-page spillover.
3. **Excel File Dialects:**
   - _Limitation:_ Legacy `.xls` or non-standard spreadsheet formats with merged headers can cause parsing errors.
   - _Mitigation:_ The import engine enforces strict header validation (রোল, শিক্ষার্থীর নাম, etc.) and executes transactional rollback with clear error messages if a file is malformed.

---

## 9. Support & Escalation Procedure

| Escalation Level             | Responsible Party                   | Contact / Channel                     | Trigger Conditions                                                                                     |
| ---------------------------- | ----------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Tier 1: School Lead**      | School IT Coordinator / Headteacher | Local school office                   | Password reset, device browser clearing, routine backup restore.                                       |
| **Tier 2: QA & Support**     | QA Automation Team                  | `support@bejkhonda.edu.bd` (Internal) | Corrupt backup file, CSV import validation errors, printer format clipping.                            |
| **Tier 3: Core Engineering** | Lead Systems Architect              | Engineering incident channel          | PWA service-worker update loop, IndexedDB schema migration failure, security vulnerability disclosure. |
