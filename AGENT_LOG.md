# AGENT_LOG — FLN Cockpit Data Entry, Number Entry & Attendance

## STEP 1 — PRE-FLIGHT & BASELINE

- **Repo root**: `/home/neo/Music/students-tracker`
- **Git status before start**: Clean working tree on `main` (`392bbc0`).
- **Branch created**: `feat/fln-cockpit-entry-attendance`
- **Package manager**: `npm` (`package-lock.json` present; `node_modules` already installed).
- **Baseline checks (on `main` before edits)**:
  - `npm run typecheck`: PASS (`tsc --noEmit`, 0 errors)
  - `npm run lint`: PASS (`lint:tokens` 0 violations, `verify:contrast` 12/12 + 72/72 WCAG AA/AAA PASS, `eslint src --max-warnings=0` 0 errors/warnings)
  - `npm run test`: PASS (34 test files, 313 tests passed; v8 coverage enabled on `src/lib/**` with 85% thresholds)
  - `npm run build`: PASS (`vite build` + `vite-plugin-pwa`, 58 precache entries)
  - Note: `verify:contrast` modified `docs/design/contrast-matrix.md`; restored via `git checkout -- docs/design/contrast-matrix.md`.

---

## STEP 2 — DISCOVERY

### Findings (with exact file paths)
1. **FLN ককপিট component & routes**:
   - Component: `src/pages/FLNCommandCenter.tsx`
   - Routes (`src/App.tsx`): `/app` (index) and `/app/fln`
   - Route title (`src/lib/navigation.ts`): `"ড্যাশবোর্ড (FLN ককপিট)"`

2. **নম্বর এন্ট্রি component, ফর্ম, validation, save function**:
   - Component: `src/pages/DataEntryConsole.tsx` (route `/app/data-entry`, sidebar label `"নম্বর এন্ট্রি"` in `src/components/Layout.tsx`).
   - Validation: `validateCellValue` (`src/lib/spreadsheet.ts`) + `parseLocalizedNumber` (`src/lib/numerals.ts`).
   - Save logic (`DataEntryConsole.tsx` `saveRowEdits`): reads `db.students.get(id)`, updates `termMarks[term]` and `marks` (when `term === "term1"`), persists via `db.transaction("rw", db.students, () => db.students.put(updatedStudent))`.
   - FLN Rubric entry: `src/pages/FLNRubricEntry.tsx` (route `/app/fln-entry`), uses `getFLSkills` (`src/lib/flnSkills.ts`), `validateCellValue`, `parseCellInput`, saves to `db.flnPhases` (`id: "${classId}_${roll}_${phase}_${subject}"`).

3. **Data sources / queries / hooks for Heatmap, Report Card, and Cockpit metrics**:
   - `FLNCommandCenter.tsx`: uses `useLiveQuery` on `db.students`, `db.classes`, `db.gradingScale`, `db.school`. Computes `overallPct` (`calculateAverage`), `assessed` (`calculateResult`, `calculateAverage`), `actionFeed` (`calculateResult` per class), and `weakestSkills` (`s.marks?.[subj.name]`).
   - `SkillGapHeatmap.tsx`: uses `useLiveQuery` on `db.students`, `db.flnPhases`, `db.mtrRecords`, `db.school`. Reads `flnPhases` (`rec.scores[st.key]`) first, falling back to `mtrRecords` or `s.marks["বাংলা" | "গণিত" | "English"]` when rubric scores are null/missing.
   - `ReportCard.tsx`: uses `useLiveQuery` on `db.students`, `db.classes`, `db.gradingScale`, `db.school`, `db.flnPhases`. Scholastic table uses `getStudentTermMarks`, `calculateTotal`, `calculateAverage`, `calculateResult`, `lookupGpaAndGrade`; FLN progress bars & Page 2 rubric table use `db.flnPhases`.

4. **DB schema & current version (`src/db/schema.ts`, `src/types/index.ts`)**:
   - Database name: `"bejkhonda-school"`.
   - Current schema version: `version(7)` (`AppDB`).
   - Existing stores: `school`, `gradingScale`, `classes`, `students` (`id, schoolId, classId, roll, &[classId+roll]`), `mtrRecords`, `snapshots`, `users`, `flnPhases` (`id, schoolId, classId, studentId, phase, subject` from v6), `localProfiles` (v7).
   - Note: `version(7)` omitted `flnPhases` from its `.stores({...})` map (Dexie preserves omitted stores), so `version(8)` must explicitly retain ALL existing stores (`school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `snapshots`, `users`, `flnPhases`, `localProfiles`) alongside the new `attendance` store.

5. **UI reactivity on data change**:
   - `dexie-react-hooks` `useLiveQuery` across all pages (`FLNCommandCenter`, `SkillGapHeatmap`, `ReportCard`, `DataEntryConsole`, `ClassRoster`, `FLNRubricEntry`). Any write to `db.students` or `db.flnPhases` automatically triggers live re-renders without reload.

6. **Existing test setup**:
   - Runner: `vitest` (`2.1.9`) with `jsdom`, `@testing-library/react`, `fake-indexeddb/auto` (`src/test/setup.ts`).
   - Coverage: `@vitest/coverage-v8` enforced on `src/lib/**` (85% lines/functions/branches/statements).
   - Playwright E2E exists in `tests/e2e/`, though `AGENTS.md` & local cache (`~/.cache/ms-playwright`) show Playwright browser binaries are not installed in this environment.

7. **Attendance & Sync status**:
   - No `attendance` table or daily attendance widget exists (only `student.attendance?: number` percentage field).
   - No Supabase sync engine or sync registry exists in `src/` (100% offline local IndexedDB). Per D4: `attendance sync pending`.

---

## DECISIONS & MINIMAL CHANGE PLAN

1. **Additive DB v8 (`src/db/schema.ts`, `src/types/index.ts`)**:
   - Add `AttendanceStatus` (`"present" | "absent" | "leave"`) and `AttendanceRecord` (`id`, `schoolId?`, `studentId`, `classId`, `date`, `status`, `updatedAt`).
   - Add `version(8)` keeping all existing stores intact plus `attendance: "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]"`.
   - Deterministic primary key `id = "${studentId}_${date}"` combined with `&[studentId+date]` guarantees re-saves overwrite cleanly with zero duplicates (D2).
   - Sync decision (D4): No Supabase sync engine exists in repo -> `attendance sync pending`.

2. **Shared Marks & Attendance Logic (R5, R6, D3)**:
   - New `src/lib/marksEntry.ts`: wraps `validateCellValue` + `parseLocalizedNumber` + atomic `db.students.put` save (updating `marks` on `term1` and `termMarks[term]`) and `db.flnPhases.put` save, so `DataEntryConsole`, `FLNMarkEntryModal`, and cockpit share the exact same validation & save code path.
   - New `src/lib/attendance.ts`: `getTodayIsoDate`, `makeAttendanceId`, `saveClassAttendance`, `summarizeAttendance`.
   - `DataEntryConsole.tsx`: add optional `embedded?: boolean` prop (default `false`, preserving `/app/data-entry` unchanged) and delegate `validateMark`/`saveRowEdits` to `src/lib/marksEntry.ts`.

3. **UI Components (D1, D5, R1, R7)**:
   - New `src/components/FLNMarkEntryModal.tsx`: modal dialog opened from student cards or `"মূল্যায়ন প্রয়োজন"` action feed cards; defaults to `"বিষয়ভিত্তিক নম্বর"` (calling `saveStudentTermMarks`, updating cockpit gauge/pending/action feed/skill-gap + ReportCard + SkillGapHeatmap) and also provides `"FLN রুব্রিক দক্ষতা"` tab (calling `saveFlnRubricScores`, updating ReportCard FLN bars/rubric table + SkillGapHeatmap). Blocks empty/negative/over-max inputs with Bengali errors.
   - New `src/components/AttendanceWidget.tsx`: class selector, today's date (`YYYY-MM-DD`), summary `"আজ উপস্থিত X / মোট Y"` in Bengali digits, per-student `উপস্থিত` / `অনুপস্থিত` / `ছুটি` toggles, Save button.
   - `src/pages/FLNCommandCenter.tsx`: preserves all existing sections/colors/copy/layout; wires student & action-feed cards to `FLNMarkEntryModal`, embeds `<DataEntryConsole embedded />` in a `"নম্বর এন্ট্রি"` section, and includes `<AttendanceWidget />`.

---

## STEP 3–8 — IMPLEMENTATION, REACTIVE VERIFICATION & TEST RESULTS

- **Commits on `feat/fln-cockpit-entry-attendance`**:
  - `feat(fln): mark entry modal on cockpit` (`src/lib/marksEntry.ts`, `src/components/FLNMarkEntryModal.tsx`, `src/pages/DataEntryConsole.tsx`, `src/pages/FLNCommandCenter.tsx`, `AGENT_LOG.md`)
  - `feat(fln): embed number entry in cockpit` (`src/pages/FLNCommandCenter.tsx`)
  - `feat(attendance): cockpit widget + store` (`src/types/index.ts`, `src/db/schema.ts`, `src/lib/attendance.ts`, `src/components/AttendanceWidget.tsx`, `src/pages/FLNCommandCenter.tsx`)
  - `fix(fln): reactive updates` (`src/pages/DataEntryConsole.tsx` — clears saved valid keys from `cellEdits` so external updates from G1 modal also reflect immediately in the embedded grid and `beforeunload` dirty flag clears on save)
  - `test(fln): add unit and integration tests for G1-G4 and T1-T6` (`src/lib/marksEntry.test.ts`, `src/lib/attendance.test.ts`, `src/pages/FLNCommandCenter.test.tsx`)

- **Verification results (after final code edit)**:
  - `npm run gate:design`: PASS (`lint:tokens` 0 violations, `verify:contrast` 12/12 + 72/72 WCAG AA/AAA PASS, `lint:eslint` `--max-warnings=0` 0 errors, `tsc --noEmit` 0 errors, `verify:overflow` PASS, `verify:text-overlap` PASS, `vite build` + PWA PASS, `verify:budget` PASS)
  - `npm run test`: PASS — **37 test files passed (37), 324 tests passed (324)**
    - `src/lib/attendance.ts`: 100% statements / 100% branch / 100% functions / 100% lines
    - `src/lib/marksEntry.ts`: 94.32% statements / 82.14% branch / 100% functions / 94.32% lines
  - Headless Chromium smoke check: Attempted against `vite preview`; `/usr/bin/chromium` exited with `SIGTRAP` (`chrome_crashpad_handler: --database is required`) in this sandboxed container (consistent with `AGENTS.md`: Playwright runs in CI only). All UI flows & IndexedDB reactivity/migration were verified via Vitest + React Testing Library + `fake-indexeddb`.

---

## STEP 9 — SELF-AUDIT (R1–R10)

- **R1 (Existing UI/colors/layout/sidebar/text/routes/filenames/fonts)**: Preserved. Sidebar (`Layout.tsx`) and `/app/data-entry` route untouched.
- **R2 (No refactor/rename/formatting-only/new deps)**: Zero new dependencies added; zero unrelated formatting churn.
- **R3 (Additive DB only)**: `AppDB.version(8)` keeps all existing stores intact (`school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `snapshots`, `users`, `flnPhases`, `localProfiles`) and adds `attendance`. Migration verified in T6.
- **R4 (Minimal touched files)**: Only planned files touched (`src/types/index.ts`, `src/db/schema.ts`, `src/pages/DataEntryConsole.tsx`, `src/pages/FLNCommandCenter.tsx`, plus new helpers/components/tests).
- **R5 & R6 (Reuse calculation, validation, save logic)**: `FLNMarkEntryModal` and `DataEntryConsole` share `src/lib/marksEntry.ts` (`validateMarkInput`, `saveStudentTermMarks`); `SkillGapHeatmap`, `ReportCard`, and `FLNCommandCenter` react via `useLiveQuery` with zero duplicated calculation logic.
- **R7 (Bengali UI & numerals)**: All new labels, errors, and summaries (`আজ উপস্থিত X / মোট Y`) use Bengali text and `toBn`.
- **R8 (Offline-only, no new network calls)**: Zero network calls/APIs added.
- **R9 (No secrets/tokens)**: Checked diff; no secrets, `.env`, or tokens committed or logged.
- **R10 (No push to main/master, no force push, no history rewrite)**: All commits on `feat/fln-cockpit-entry-attendance`.

