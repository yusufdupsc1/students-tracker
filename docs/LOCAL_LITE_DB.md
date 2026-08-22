# Local Database — 100% in-browser

The app uses a **100% in-browser database** — no external server, no env vars.

## How it works

1. On first launch, IndexedDB `bejkhonda-school-v2` is created via Dexie
   (`src/db/schema.ts`), tables: `school`, `gradingScale`, `classes`, `students`,
   `mtrRecords`, `snapshots`, `users`.
2. `seedDatabase()` (`src/db/seed.ts`) runs during init — if `classes` is empty it
   loads `src/data/seed.json` (the school's real data: 106 students, classes 1–5)
   plus the default grading scale. Then `ensurePrimaryClassesOnly()` guarantees
   classes 1–5 exist and removes leftover **empty** 6+ class configs from older
   installs (classes that still hold students are kept and logged).
3. **Auth is local** (`src/lib/localAuth.ts`): users in the Dexie `users` table,
   session in `localStorage` (`bejkhonda-session`), passwords
   SHA-256(`email::password`) — the email salt is used for **both** signup and
   sign-in.
4. **Persistence**: `navigator.storage.persist()` is requested on first load so the
   browser is less likely to evict IndexedDB under storage pressure.
5. All CRUD is local: Roster, Report Card, MTR, Search, QR, Settings,
   Import/Export — zero network calls.

## Versioned factory reset

`src/lib/factoryReset.ts` compares `package.json` version with
`localStorage['bejkhonda-app-version']`. On a mismatch (new deploy) it wipes
localStorage, IndexedDB (current **and** legacy DB names), Cache Storage and
service workers once, then reloads — so a breaking release never leaves a
browser on a broken half-migrated state. Settings → Danger zone (and the FLN
data-control panel) trigger the same reset manually.

## Verify in DevTools

- Application → IndexedDB → `bejkhonda-school-v2` → tables
- Application → Local Storage → `bejkhonda-session` → `{id, email}`
- Network tab → no external requests while using the app

## Private-mode fallback

If IndexedDB is blocked (private browsing), local auth mirrors users/school to
`localStorage` keys `bejkhonda-users-fallback` / `bejkhonda-school-fallback`.

## Clearing the data

- UI: Settings → Danger zone → type `RESET`
- Manual: DevTools → Application → Storage → Clear site data
