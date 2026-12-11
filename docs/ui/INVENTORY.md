# UI Component & Page Inventory (Atomic Design Restructure)

**Generated:** 2026-12-02  
**Branch:** `feat/outbox-sync`  
**Scope:** All `25` component files under `src/components/` and `22` route/page modules under `src/pages/`.

---

## 1. Priority Giant Pages Split First

| Page File | Baseline Lines | Embedded Sub-Components / Concerns | Timers / Side Effects | Target Split Architecture |
|---|---:|---|---|---|
| `src/pages/ReportCard.tsx` | **1,865** | `incompleteStudents` preflight check, `subjectRow` / `promotionLabel` helpers, `AchievementBadge`, `ReportCardView` (2-page A4 sheet: Page 1 term/annual marks + grading legend; Page 2 FLN mastery + teacher remark + signatures), Term/Class/Student/Batch toolbar, Incomplete warning banner, WhatsApp modal (with focus trap & privacy phone mask), Print preflight modal, URL param sync, 6 Dexie `useLiveQuery` calls | Clipboard timeout, modal focus-trap effects | - **Page (`<= 150 lines`):** `src/pages/ReportCard.tsx` (composition + wiring via `useReportCardData`)<br>- **Hook:** `src/hooks/useReportCardData.ts`<br>- **Pure Helpers:** `src/lib/reportCard.ts` (`incompleteStudents`, `subjectRow`, `promotionLabel`, `getPhaseAvg`)<br>- **Atom:** `AchievementBadge` in `src/components/atoms/Badge.tsx`<br>- **Molecules:** `ReportMarksTable.tsx`, `ReportFlnProgressGrid.tsx`, `ReportGradeLegend.tsx`, `SignatureFooter.tsx`<br>- **Organisms (`<= 200 lines`):** `ReportCardToolbar.tsx`, `ReportCardSheet.tsx`, `ReportCardPageOne.tsx`, `ReportCardPageTwo.tsx`, `WhatsAppShareModal.tsx`, `PrintPreflightModal.tsx` |
| `src/pages/FLNCommandCenter.tsx` | **439** (previously noted up to ~964 before prior extractions) | Local `toBn` duplicate, `LiveClock` (1s interval timer), Cockpit Hero Header, 4-card FLN KPI summary strip + quick links, embeds `FLN10SkillEntryPanel` (**984 lines**), embeds `SkillGapHeatmapSection` (**425 lines**), Class-wise FLN Phase Progress matrix, 5 Dexie `useLiveQuery` calls | `LiveClock` `setInterval(1000)` + `new Date()` | - **Page (`<= 120 lines`):** `src/pages/FLNCommandCenter.tsx` (composition + wiring via `useFlnCommandData`)<br>- **Hook:** `src/hooks/useFlnCommandData.ts`<br>- **Leaf Atom (timer isolated):** `src/components/atoms/LiveClock.tsx` (uses `src/lib/numerals.ts` `toBn`)<br>- **Molecules:** `FlnSummaryCard.tsx`, `ClassPhaseProgressRow.tsx`<br>- **Organisms (`<= 200 lines`):** `FlnCockpitHero.tsx`, `FlnSummaryStrip.tsx`, `FlnPhaseProgressList.tsx`, plus decomposed `FLN10SkillEntryPanel` & `SkillGapHeatmapSection` organisms |

---

## 2. Existing `src/components/` Inventory (25 Files)

> Rule check: **Tokens only (no literal hex)**, **Atoms = props only / zero data hooks**, **Molecules = compose atoms / UI-only state**, **Organisms = hooks only (ZERO direct `db/`, `dexie*`, `repositories/`, or `services/` imports)**, **Templates = layout shell**, **All component files <= 200 lines**.

| Current File | Lines | Oversize (`>200`) | Target Layer & Target Path(s) | Direct Data / Boundary Violations | Hex / Token / Timer Notes |
|---|---:|---|---|---|---|
| `src/components/PageLoader.tsx` | 17 | No | **Atom** → `src/components/atoms/PageLoader.tsx` | Clean | Clean |
| `src/components/EmptyState.tsx` | 70 | No | **Atom + Molecule** → `atoms/EmptyIllustration.tsx`, `molecules/EmptyState.tsx` | Clean | **Hex violation:** 6 hardcoded hex fills/strokes in `EmptyIllustration`; arbitrary `rounded-[1.5rem]` |
| `src/components/DarkModeToggle.tsx` | 92 | No | **Atom + Molecule** → `atoms/ThemeToggleButton.tsx`, `molecules/DarkModeToggle.tsx` | Reads `localStorage` via `boundarySchemas` + `errorReporter` (UI theme pref -> move pref helper to hook `useThemePreference`) | Touch target sizing check (`44px`) |
| `src/components/PreflightFailureScreen.tsx` | 111 | No | **Template** → `src/components/templates/PreflightFailureScreen.tsx` | Type-only import from `lib/bootPreflight` (move type to `types/` or keep `import type` allowed cleanly) | Clean tokens |
| `src/components/InstallPrompt.tsx` | 114 | No | **Molecule + Hook** → `molecules/InstallPromptCard.tsx`, `hooks/useInstallPrompt.ts` | Calls `reportError` & binds `beforeinstallprompt` | Extract PWA install prompt listener into hook |
| `src/components/ProtectedRoute.tsx` | 126 | No | **Organism** → `src/components/organisms/ProtectedRoute.tsx` | Uses `AuthContext` & `auth/policy` | Enforce 44px touch targets |
| `src/components/BottomNav.tsx` | 136 | No | **Molecule / Navigation** → `molecules/BottomNav.tsx` | Clean (no DB/services; pure router links + callback) | Meets 48px min-h |
| `src/components/VirtualList.tsx` | 156 | No | **Molecule** → `src/components/molecules/VirtualList.tsx` | Clean | Generic windowing helper stays UI-only |
| `src/components/ChangePasswordCard.tsx` | 158 | No | **Organism + Hook** → `organisms/ChangePasswordCard.tsx`, `hooks/useChangePasswordForm.ts` | Uses `AuthContext` | Use shared atom inputs/buttons >= 44px |
| `src/components/OfflineBanner.tsx` | 174 | No | **Atom/Molecule + Hook** → `molecules/OfflineBanner.tsx`, `atoms/OfflineElapsedLabel.tsx`, `hooks/useOnlineStatus.ts` | Uses `navigator.onLine` + timer | **Timer isolated** into leaf clock/duration component |
| `src/components/Toast.tsx` | 197 | No | **Context + Molecule + Organism** → `contexts/ToastContext.tsx`, `molecules/ToastBanner.tsx`, `organisms/ToastContainer.tsx` | Timer (`setTimeout`) + `reportError` | Split pure presentation (`ToastBanner` <= 120L) from `ToastContext` |
| `src/components/ErrorBoundary.tsx` | 237 | **YES** | **Molecule + Organism** → `molecules/ErrorFallbackCard.tsx`, `organisms/ErrorBoundary.tsx` | Imports `lib/backup` (`downloadBackup`) & `lib/errorReporter` directly! | Extract backup action via callback/hook; split <= 160L each |
| `src/components/ConflictResolverDialog.tsx` | 241 | **YES** | **Molecule** → `molecules/ConflictResolverDialog.tsx` | Clean | **Duplicate focus-trap** -> use shared `molecules/ModalDialog.tsx` -> reduces < 170L |
| `src/components/NumericStepper.tsx` | 242 | **YES** | **Molecule + UI Hook** → `molecules/NumericStepper.tsx`, `hooks/useRepeatPress.ts` | Imports `reportError` (`navigator.vibrate`) | **Timer isolated** (`setInterval` long press); reduces < 190L |
| `src/components/AppLogo.tsx` | 270 | **YES** | **Atoms** → `atoms/AppLogoMark.tsx`, `atoms/AppLogo.tsx` | Clean (only `useId`) | **Hex violation:** linearGradient hex stops -> tokenize via CSS vars in `src/styles/tokens.css`; split <= 150L |
| `src/components/AttendanceWidget.tsx` | 359 | **YES** | **Organism + Hook** → `organisms/AttendanceWidget.tsx`, `molecules/AttendanceStudentRow.tsx`, `hooks/useAttendanceHooks.ts` | **DB + Services violation:** imports `../db/schema`, `dexie-react-hooks`, `../services` directly | Split <= 180L each; data via hook |
| `src/components/CommandPalette.tsx` | 386 | **YES** | **Organism + Hook** → `organisms/CommandPalette.tsx`, `molecules/CommandOptionRow.tsx`, `hooks/useCommandPaletteData.ts` | **DB violation:** imports `../db/schema`, `dexie-react-hooks` directly | **Duplicate focus-trap** + debounce timer; split <= 180L |
| `src/components/SyncStatusModal.tsx` | 410 | **YES** | **Organism + Molecules + Hook** → `organisms/SyncStatusModal.tsx`, `organisms/SyncDeadLetterPanel.tsx`, `hooks/useSyncStatus.ts` | **Repository + Service violation:** imports `../repositories/outboxRepo`, `../services/syncService` directly! | Move `replay`/`export`/`resolve` calls into `useSyncStatus` hook; `countdown` timer isolated; each file <= 190L |
| `src/components/SkillGapHeatmapSection.tsx` | 425 | **YES** | **Organisms + Molecules + Hook** → `organisms/SkillGapHeatmapSection.tsx`, `organisms/SkillGapMatrixTable.tsx`, `molecules/SkillGapSummaryCards.tsx`, `hooks/useSkillGapData.ts` | **DB violation:** imports `../db/schema`, `dexie-react-hooks` directly | Split <= 180L each |
| `src/components/FLNMarkEntryModal.tsx` | 618 | **YES** | **Organisms + Hook** → `organisms/FLNMarkEntryModal.tsx`, `molecules/FlnModalTermsTab.tsx`, `molecules/FlnModalSkillsTab.tsx`, `hooks/useFlnEntryHooks.ts` | **DB + Services violation:** imports `../db/schema`, `dexie-react-hooks`, `../services` directly | **Duplicate focus-trap**; split <= 190L each |
| `src/components/StudentFormModal.tsx` | 629 | **YES** | **Molecules / Organisms** → `molecules/StudentMarksFields.tsx`, `molecules/StudentExtendedFields.tsx`, `organisms/StudentFormModal.tsx` | Clean (props-only currently) | **Duplicate focus-trap** -> use `ModalDialog.tsx`; split <= 190L each |
| `src/components/AttendanceTrendWidget.tsx` | 632 | **YES** | **Organisms + Hook** → `organisms/AttendanceTrendWidget.tsx`, `organisms/AttendanceTrendChart.tsx`, `organisms/AttendanceQuickUpdateBar.tsx`, `hooks/useAttendanceHooks.ts` | **DB + Services violation:** imports `../db/schema`, `dexie-react-hooks`, `../services` directly | Timer (`noticeTimerRef`); split <= 190L each |
| `src/components/Icons.tsx` | 861 | **YES** | **Atoms (barrel + modules)** → `atoms/icons/{NavigationIcons,ActionIcons,StatusIcons,AcademicIcons}.tsx` + `atoms/Icons.tsx` barrel | Clean | Split into 4 icon category files (each <= 190L); SVG `currentColor` only (zero hex) |
| `src/components/Layout.tsx` | 936 | **YES** | **Template + Organisms + Nav Config + Hook** → `templates/AppShellTemplate.tsx`, `organisms/{AppSidebar,AppTopHeader,MobileNavDrawer,BackupWarningBanner}.tsx`, `lib/navConfig.ts`, `hooks/useLayoutData.ts` | **DB + Lib-IO violation:** imports `../db/schema`, `dexie-react-hooks`, `../lib/backup`, `../lib/persistence`, `../lib/factoryReset` | Split <= 180L each; **duplicate focus-trap** in mobile drawer -> clean accessible drawer |
| `src/components/FLN10SkillEntryPanel.tsx` | 984 | **YES** | **Organisms + Molecules + Hook** → `organisms/FLN10SkillEntryPanel.tsx`, `organisms/Fln10Toolbar.tsx`, `molecules/Fln10StudentRow.tsx`, `molecules/Fln10CellInput.tsx`, `hooks/useFlnEntryHooks.ts` | **Service violation:** imports `../services` (`saveFlnPhaseBatchAuthorized`) directly | Split <= 190L each; debounce timer in hook |

---

## 3. Existing `src/pages/` Inventory (22 Files)

| Page File | Lines | Oversize (`>200`) | Concerns / Refactor Status |
|---|---:|---|---|
| `src/pages/ReportCard.tsx` | **1,865** | **YES** | **Target Priority #1 (split in this sprint)** → composition-only page `< 150` lines backed by `useReportCardData` + 6 organisms/molecules |
| `src/pages/ClassRoster.tsx` | 1,401 | **YES** | Backlog candidate (uses `db` + `services` directly; embeds marks spreadsheet + roster table + delete/undo) |
| `src/pages/Import.tsx` | 1,303 | **YES** | Backlog candidate (CSV/JSON/XLSX import, diff preview, encrypted & plain backup UI, manual add modal) |
| `src/pages/FLNRubricEntry.tsx` | 1,113 | **YES** | Backlog candidate (full-page spreadsheet entry) |
| `src/pages/DataEntryConsole.tsx` | 1,033 | **YES** | Backlog candidate (marks spreadsheet console) |
| `src/pages/Settings.tsx` | 980 | **YES** | Backlog candidate (school config, subjects, grading weights, security, factory reset) |
| `src/pages/Dashboard.tsx` | 970 | **YES** | Backlog candidate (school cockpit overview + KPI cards + quick nav) |
| `src/pages/MtrTracking.tsx` | 753 | **YES** | Backlog candidate (MTR binary rubric grid) |
| `src/pages/AdminDashboard.tsx` | 701 | **YES** | Backlog candidate (user approval, role assignment, audit log viewer) |
| `src/pages/StudentSearch.tsx` | 540 | **YES** | Backlog candidate (NFC search + filter + inline result card) |
| `src/pages/SkillGapHeatmap.tsx` | 536 | **YES** | Backlog candidate (heatmap full view + matrix) |
| `src/pages/FontTest.tsx` | 502 | **YES** | Dev route only |
| `src/pages/FLNCommandCenter.tsx` | **439** | **YES** | **Target Priority #2 (split in this sprint)** → composition-only page `< 120` lines backed by `useFlnCommandData`, leaf `<LiveClock />`, & organisms |
| `src/pages/TokenShowcase.tsx` | 412 | **YES** | Dev route only (has literal hex descriptions in showcase docs — exempt/dev-only) |
| `src/pages/Landing.tsx` | 405 | **YES** | Marketing/landing composition |
| `src/pages/Signup.tsx` | 374 | **YES** | Auth page (could reuse `AuthSplitTemplate`) |
| `src/pages/TypographyLab.tsx` | 298 | **YES** | Dev route only |
| `src/pages/DashboardCharts.tsx` | 273 | **YES** | Sub-charts used by Dashboard |
| `src/pages/Login.tsx` | 265 | **YES** | Auth page |
| `src/pages/QrIds.tsx` | 233 | **YES** | QR ID cards + has QR hex palette constants (`dark`/`light`) |
| `src/pages/DailyAttendance.tsx` | 98 | No | Clean composition page (`AttendanceWidget` + `AttendanceTrendWidget`) |
| `src/pages/NotFound.tsx` | 78 | No | Clean leaf page |

---

## 4. Duplicate Code & Styling Audit Summary

1. **Duplicated Numeral Formatting (`toBn`):**
   - `FLNCommandCenter.tsx:19` defines private `BN_DIGITS` + `toBn()` instead of importing canonical `toBn` from `src/lib/numerals.ts`.
   - `ReportCard.tsx` uses raw numbers/digits in several headings/badges while `toBn` lives in `src/lib/numerals.ts`.
2. **Duplicated Accessible Modal Focus-Trap Boilerplate (5 copies):**
   - `CommandPalette.tsx` (L266–284), `ConflictResolverDialog.tsx` (L58–84), `FLNMarkEntryModal.tsx` (L147–183), `StudentFormModal.tsx` (L121–170), `Layout.tsx` mobile drawer (L297–331), and `ReportCard.tsx` WhatsApp modal (L1127–1155) all re-implement `Escape` + `Tab`/`Shift+Tab` focus trapping independently.
   - **Consolidation:** Extract single accessible `ModalDialog.tsx` molecule (`src/components/molecules/ModalDialog.tsx`) with built-in focus-trap, Escape dismissal, trigger focus restore, and >= 44px close button.
3. **Duplicated Live Timer / Clock Side-Effects:**
   - `FLNCommandCenter.tsx` embeds `LiveClock` (`setInterval(..., 1000)`) inline instead of isolating it in `src/components/atoms/LiveClock.tsx`.
   - `OfflineBanner.tsx` embeds live elapsed second timer inline instead of isolating into leaf `OfflineDurationText.tsx`.
   - `NumericStepper.tsx` mixes long-press interval timers directly into UI rendering instead of `useRepeatPress.ts`.
4. **Hardcoded Hex Colors Outside Single Token Source (`src/styles/tokens.css`):**
   - `EmptyState.tsx` (`EmptyIllustration` SVG) uses 6 raw hex colors (`#f0fdf4`, `#bbf7d0`, `#86efac`, `#d1fae5`, `#10b981`, `#059669`).
   - `AppLogo.tsx` uses raw hex gradient stops instead of CSS custom properties from `tokens.css`.
   - `tailwind.config.js` hardcodes `whatsapp`, `bd-green-*`, `bd-red-*`, `gold-*` hex values instead of referencing CSS variables defined in `src/styles/tokens.css`.
   - `QrIds.tsx` hardcodes `#064e3b` / `#ffffff` for QR rendering instead of token helper.
5. **Direct DB / Repository / Service Coupling Inside Components:**
   - `7` components directly import `db` (`../db/schema`) or `dexie-react-hooks`: `AttendanceTrendWidget`, `AttendanceWidget`, `CommandPalette`, `FLNMarkEntryModal`, `Layout`, `SkillGapHeatmapSection`.
   - `6` components directly import `services/` or `repositories/`: `AttendanceTrendWidget`, `AttendanceWidget`, `FLN10SkillEntryPanel`, `FLNMarkEntryModal`, `SyncStatusModal` (`outboxRepo` + `syncService`), `ErrorBoundary` (`lib/backup` + `lib/errorReporter`).

---

## 5. Architecture Boundary Rules Enforced

| Layer | Folder Pattern | Allowed Downward Dependencies | Forbidden Dependencies |
|---|---|---|---|
| **Atoms** | `src/components/atoms/**` | React (UI hooks `useId`/`useState`/`useEffect` for local visual/timer state only), `src/types/**`, pure constants/formatters (`lib/numerals`, `lib/classes`) | `molecules`, `organisms`, `templates`, `pages`, `hooks`, `contexts`, `services`, `repositories`, `db`, `dexie*`, `@supabase/*` |
| **Molecules** | `src/components/molecules/**` | `atoms`, `molecules`, React UI state/refs, `lib` UI formatters/validators, `types` | `organisms`, `templates`, `pages`, data `hooks`, `contexts`, `services`, `repositories`, `db`, `dexie*`, `@supabase/*` |
| **Organisms** | `src/components/organisms/**` | `atoms`, `molecules`, `organisms`, `hooks`, `contexts`, `auth`, pure `lib`/`domain`, `types` | `templates`, `pages`, `services`, `repositories`, `db`, `dexie*`, `@supabase/*` |
| **Templates** | `src/components/templates/**` | `atoms`, `molecules`, `organisms`, `templates`, `hooks`, `contexts`, `types` | `pages`, `services`, `repositories`, `db`, `dexie*`, `@supabase/*` |
| **Pages** | `src/pages/**` | `atoms`, `molecules`, `organisms`, `templates`, `hooks`, `contexts`, `lib`, `auth`, `domain`, `types` | New/refactored pages (`FLNCommandCenter`, `ReportCard`) wire hooks/templates/organisms only |
