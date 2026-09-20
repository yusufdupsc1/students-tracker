# Interaction Design & Navigation Quality Report

**Document ID:** `QC-04-NAVIGATION`  
**Date:** 2026-09-20  
**Lead:** Interaction-Design & Frontend Lead  
**Scope:** Routing, Auth Flow Preservation, Open Redirect Prevention, Context Awareness, Mobile Navigation Hierarchy, Dead-End Elimination, E2E Test Suite  
**Status:** **PASS** (100% Tests Passing, Zero Regressions, Zero Open Redirects)

---

## 1. Executive Summary & Verification Verdict

A teacher in rural or semi-urban Bangladesh accessing the Student Tracker via shared links (e.g. WhatsApp, SMS, or bookmarks) must never lose their requested context—even if their session has expired or they are prompted to authenticate locally. Furthermore, mobile interactions must feel native and accessible, secondary navigation must not get lost, and external actors must be strictly blocked from leveraging authentication callbacks for phishing or open redirects.

This milestone establishes:
1. **Lossless Deep Linking:** Deep link parameters (`class`, `classId`, `student`, `studentId`, `roll`, `term`) are captured prior to authentication redirects and restored after credentials or demo sign-in.
2. **Hardened Open Redirect Prevention:** A dedicated URL sanitizer (`sanitizeReturnUrl`) enforces strict same-origin path validation, blocking protocol-relative URLs (`//`), backslash tricks (`/\`), control characters, and dangerous URI schemes (`javascript:`, `data:`).
3. **Persistent Context & Active Breadcrumbs:** Desktop topbars and mobile headers now display active route titles, document titles, and real-time class/term chips.
4. **Accessible Mobile Navigation:** The mobile "More" bottom sheet provides immediate access to secondary modules (FLN, Heatmap, Skill Gap, Marks Entry, Analytics, Settings), supports keyboard navigation (`Escape` key close), and maintains state without unexpected context loss.
5. **Zero Dead-End Screens:** Catch-all 404 recovery page with route shortcuts and helpful empty states on Class Roster and Report Card.

### Verification Status Matrix

| Pipeline / Tool | Command | Exit Code | Results | Status |
| :--- | :--- | :---: | :--- | :---: |
| **Unit Tests (Navigation)** | `npx vitest run src/lib/navigation.test.ts` | `0` | 9/9 tests passed (100%) | **PASS** |
| **Full Unit Suite** | `npm run test` | `0` | 78/78 tests passed across 12 files | **PASS** |
| **Navigation E2E Suite** | `npx playwright test tests/e2e/navigation.spec.ts` | `0` | 14/14 tests passed (Chromium & Mobile Chrome) | **PASS** |
| **Existing E2E (Smoke + Print)** | `npm run e2e` | `0` | 18/18 tests passed | **PASS** |
| **Typecheck** | `npm run typecheck` (`tsc --noEmit`) | `0` | Zero errors | **PASS** |
| **Production Build** | `npm run build` | `0` | Bundled + PWA Service Worker precached | **PASS** |

---

## 2. Route & Deep-Link Matrix

| Route | Purpose | Supported Query Parameters | Auth Required | Unauthenticated Behavior | Post-Auth Destination |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `/login` | Authentication & Demo entry | `returnTo` (validated) | No | Renders login / demo buttons | Destination specified in `returnTo` or `/app` |
| `/signup` | School initialization | `returnTo` (validated) | No | Renders signup form | Destination specified in `returnTo` or `/app` |
| `/app` | Main dashboard | — | Yes | Redirects to `/login?returnTo=/app` | `/app` |
| `/app/roster` | Class roster & student list | `classId`, `class` | Yes | Redirects to `/login?returnTo=/app/roster...` | `/app/roster?classId=...` |
| `/app/report-card` | Student academic report card | `classId`, `class`, `studentId`, `student`, `roll`, `term` | Yes | Redirects to `/login?returnTo=/app/report-card...` | `/app/report-card?classId=...&roll=...&term=...` |
| `/app/search` | Student search & profile lookup | `q` | Yes | Redirects to `/login?returnTo=/app/search...` | `/app/search` |
| `/app/fln` | FLN foundational literacy tracker | — | Yes | Redirects to `/login?returnTo=/app/fln` | `/app/fln` |
| `/app/heatmap` | Class performance heatmap | — | Yes | Redirects to `/login?returnTo=/app/heatmap` | `/app/heatmap` |
| `/app/skill-gap` | Diagnostic skill gap tracker | — | Yes | Redirects to `/login?returnTo=/app/skill-gap` | `/app/skill-gap` |
| `/app/marks-entry` | Tabular marks entry | — | Yes | Redirects to `/login?returnTo=/app/marks-entry` | `/app/marks-entry` |
| `/app/analytics` | Academic trends & summary | — | Yes | Redirects to `/login?returnTo=/app/analytics` | `/app/analytics` |
| `/app/settings` | Academic settings & backups | — | Yes | Redirects to `/login?returnTo=/app/settings` | `/app/settings` |
| `/app/*` | 404 Recovery Screen | — | Yes | Renders recovery cards & navigation links | Safe recovery to `/app` or other tools |

---

## 3. Deep Link Preservation & Open Redirect Security

### 3.1 Preservation Mechanism
When an unauthenticated teacher attempts to access a protected URL:
1. `ProtectedRoute.tsx` intercepts the request:
   ```ts
   const returnTo = location.pathname + location.search + location.hash;
   return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} state={{ from: location }} replace />;
   ```
2. `Login.tsx` and `Signup.tsx` read `returnTo` from search parameters (or `location.state.from`) and passes it to `sanitizeReturnUrl()`:
   ```ts
   const rawReturnTo = searchParams.get('returnTo') || location.state?.from?.pathname || '/app';
   const target = sanitizeReturnUrl(rawReturnTo, '/app');
   navigate(target, { replace: true });
   ```
3. In `ReportCard.tsx`, search parameters are flexibly parsed:
   - `classId` / `class`: Resolves class numeric identifier.
   - `studentId` / `student`: Resolves student database ID.
   - `roll`: Resolves student roll number within class.
   - `term`: Resolves active evaluation term (`term1`, `term2`, `term3`, `annual`).
4. To prevent initial state wiping while Dexie queries load asynchronously, `ReportCard.tsx` preserves initial URL parameters until records resolve.

### 3.2 Security Validation (`sanitizeReturnUrl`)
To prevent malicious redirect injection attacks:
- **Absolute URLs Rejected:** Any target starting with `http:`, `https:`, `ftp:`, etc., is rejected.
- **Protocol-Relative URLs Blocked:** Targets beginning with `//` or `/\` are rejected.
- **Script Injection Neutralized:** `javascript:`, `data:`, `vbscript:` schemes are blocked.
- **Control Characters Scrubbed:** Form feeds, newlines, carriage returns, and backslashes are sanitized.
- **Same-App Prefix Enforcement:** Valid targets must strictly begin with `/app` (or `/login`/`/signup`). All invalid inputs default safely to `/app`.

---

## 4. Mobile Ergonomics & Navigation Architecture

### 4.1 Primary vs. Secondary Navigation Hierarchy
- **Desktop Navigation:**
  - Sidebar hosts primary daily workflows: ড্যাশবোর্ড (Dashboard), শ্রেণি ও শিক্ষার্থী (Roster), ফলাফল কার্ড (Report Card), শিক্ষার্থী খুঁজুন (Search).
  - Bottom group hosts secondary utilities: FLN, হিটম্যাপ (Heatmap), দুর্বলতা (Skill Gap), নম্বর এন্ট্রি (Marks Entry), অ্যানালিটিক্স (Analytics), সেটিংস (Settings).
- **Mobile Navigation Bar (4-slot):**
  1. ড্যাশবোর্ড (`/app`)
  2. শ্রেণি তালিকা (`/app/roster`)
  3. ফলাফল কার্ড (`/app/report-card`)
  4. আরও... (Opens "More" Sheet)
- **Mobile "More" Bottom Sheet:**
  - Opens cleanly with slide-up transition and backdrop scrim.
  - Exposes all secondary tools with descriptive subheadings and icons.
  - Fully accessible:
    - `role="dialog"` and `aria-modal="true"`
    - Keyboard `Escape` listener on `window` to close immediately
    - Explicit `ESC` close badge button in sheet header
    - Backdrop tap/click dismissal
    - Preserves application state and context upon close

### 4.2 Obvious Active Context & Titles
- **Document Title Synchronization:** Every route change triggers `document.title = ...` with localized Bengali names (e.g. `ফলাফল কার্ড | Bejkhonda School Tracker`).
- **Desktop Breadcrumb Context:** Topbar renders dynamic trail: `অ্যাপ / ফলাফল কার্ড • শ্রেণি ৩ (২য় প্রান্তিক)`.
- **Mobile Header Context:** Displays active page name and badge chip for selected class/term context.

---

## 5. Elimination of Dead-End Screens

1. **404 Recovery (`NotFound.tsx`):**
   - Unrecognized routes (e.g. `/app/unknown-tool`) render an informative recovery interface with quick navigation actions to Dashboard, Roster, Report Card, and Search.
2. **Interactive Empty States:**
   - On Class Roster: If a selected class has 0 students, an empty state guides the user to add students via "নতুন শিক্ষার্থী যোগ করুন".
   - On Report Card: If no students exist for the selected class, an empty card displays an action button linking directly to `/app/roster?classId=${classId}`.

---

## 6. E2E Test Suite Matrix (`tests/e2e/navigation.spec.ts`)

| # | Test Scenario | Verified Assertions | Browser Projects | Status |
| :- | :--- | :--- | :--- | :---: |
| 1 | Direct Report Card deep link | Preserves `class=3&roll=5&term=term2` through Login, returns to exact student ("মোছা: মাছতুরা") & term ("দ্বিতীয় প্রান্তিক মূল্যায়ন") | Chromium, Mobile Chrome | **PASS** |
| 2 | Direct Report Card with `studentId` alias | Preserves `classId=1&studentId=1_1&term=annual` through Login, renders annual consolidated report for "মেঘনা" | Chromium, Mobile Chrome | **PASS** |
| 3 | Open redirect rejection | Rejects `https://evil.com/phish`, `//attacker.com/steal`, and `javascript:alert(1)` returning safely to `/app` | Chromium, Mobile Chrome | **PASS** |
| 4 | Student search direct link | Search query "মাছতুরা" displays student card with "ফলাফল কার্ড →" action button navigating directly to exact report | Chromium, Mobile Chrome | **PASS** |
| 5 | Mobile More sheet & keyboard Escape | Sheet opens via mobile trigger button, displays secondary links, closes predictably via `Escape` key | Chromium, Mobile Chrome | **PASS** |
| 6 | 404 Recovery screen | Visiting `/app/non-existent-feature-xyz` renders friendly 404 recovery UI with active links to Roster & Dashboard | Chromium, Mobile Chrome | **PASS** |
| 7 | Zero console errors | Navigation transitions across Dashboard, Roster, Report Card, Search, Settings produce zero runtime errors or unhandled rejections | Chromium, Mobile Chrome | **PASS** |

---

## 7. Sign-off & Next Steps

All acceptance criteria defined in milestone 04 are satisfied. The navigation architecture guarantees zero context loss, robust defenses against open redirect vulnerabilities, and responsive, keyboard-accessible navigation across desktop and mobile form factors.
