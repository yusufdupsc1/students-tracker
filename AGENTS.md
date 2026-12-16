# Agent Guide — students-tracker

> **This file is the source of truth for agents.** If README/package.json disagree, this file + code win. Keep it short; do not paste PROGRESS.md/AGENT_LOG.md into context.

Offline-first PWA (React 18 + TS + Vite + Tailwind + Dexie/IndexedDB) for Bejkhonda School result tracking. Bengali UI, mobile-first. IndexedDB is the source of truth and the app runs fully offline with no backend. **Optional** Supabase sync exists (`src/repositories/supabaseSyncGateway.ts`, `src/services/syncService.ts`, `supabase/migrations/`) and activates only when `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are set — see SUPABASE_SETUP.md. Claims of "100% local, no external DB" elsewhere are stale.

## Known critical issues (verified 2026-12-15)

1. **Sync auth mismatch — sync cannot succeed as wired.** App auth is local PBKDF2 (`src/lib/localAuth.ts`); there is no Supabase Auth / `@supabase/supabase-js` client. `syncService.resolveTransport()` passes no `getAccessToken`, so the gateway sends the anon key as Bearer → `auth.uid()` is null → `app.is_approved_member()` (migration 000001) fails and `apply_sync_mutation` (SECURITY INVOKER, granted to `authenticated` only, migration 000003) rejects with 42501. **Do NOT "fix" this by granting anon access or trusting a client-supplied `school_id`** (SUPABASE_SETUP.md §Auth note suggests this — it would let anyone with the public anon key write any school's data). Correct fix: real Supabase Auth session → JWT via `getAccessToken`.
2. **Silent-ack data loss in RPC:** `apply_sync_mutation`'s ELSE branch returns `applied: true` for unhandled entities (`grading_scale`, `classes`, `user`, `batch_import`) without writing. Client marks them synced. Treat unknown-entity ack as a bug, not success.
3. **RLS tests are string-matching only.** `src/auth/supabaseRlsContract.test.ts` regex-reads SQL; the pgTAP files in `supabase/tests/` (plan 14/6/3) are **not executed in CI** (no pg_prove/supabase test job). RLS correctness is unverified against a real Postgres.
4. **`xlsx` supply-chain risk:** pinned to `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (not npm registry). `npm ci` needs that CDN; restricted networks will fail. Pin + checksum/vendor before relying on reproducible installs.
5. **PII first:** real student data. Priority order is RLS correctness → backup/restore → data-loss paths → UI polish. Never commit `.env.local`, seed files with real data, or PII screenshots. `npm run verify:no-pii` checks `dist/` only.

## MCP setup (`.mcp.json`, project-scoped)

Three servers are configured in `.mcp.json`; `.claude/settings.json` sets `enableAllProjectMcpServers: true`. Start Claude Code **from this repo directory** so the project config loads. No secrets are committed — every token comes from your shell environment:

```bash
./scripts/mcp-setup.sh          # prompts silently for tokens → ~/.students-tracker-mcp.env (chmod 600)
                                # + gitignored .claude/settings.local.json `env`; installs github-mcp-server if missing
./scripts/mcp-setup.sh --check  # verify only (env present? binary found? claude mcp list)
```

Or manually: `export GITHUB_PERSONAL_ACCESS_TOKEN=...` (fine-grained PAT, this repo only), `SUPABASE_ACCESS_TOKEN=sb_pat_...` (dashboard → Account → Access Tokens; note the PAT itself is full-access — safety comes from the server's `--read-only` flag, so a dedicated project-scoped Supabase account is recommended), `SUPABASE_PROJECT_REF=...` (from the dashboard URL). Then `claude mcp list` from the repo root — github + supabase should connect.

| Server | Command | Mode | Termux status (verified 2026-12-15) |
|---|---|---|---|
| `github` | `github-mcp-server stdio --toolsets=repos,issues,pull_requests,actions --read-only` | Read-only; drop `--read-only` only with a scoped token and explicit ask | ✅ Works: official linux/arm64 release binary installed to `$PREFIX/bin` (v2.3.0, handshake verified). Reinstall: download `github-mcp-server_linux_arm64.tar.gz` from github/github-mcp-server releases. On desktop use Docker image or the same binary from PATH. |
| `supabase` | `npx -y @supabase/mcp-server-supabase --read-only --project-ref $SUPABASE_PROJECT_REF` | **Read-only enforced server-side** | ✅ Works via npx (v0.21.0, handshake verified; first run downloads the package). |
| `playwright` | `npx -y @playwright/mcp@latest --isolated --headless` | Local browser, ephemeral profile | ❌ **Fails on Android**: playwright-core throws `Unsupported platform: android`. Keep the config for desktop/CI machines; on Termux expect this one health check to fail — e2e stays CI-only here (`.github/workflows/ci.yml`). |

Rules: GitHub writes only when explicitly asked (and only after removing `--read-only` deliberately). Supabase MCP is for inspecting schema/RLS/logs — **never** apply migrations or write data via MCP; changes go through reviewed files in `supabase/migrations/`. Global servers (context7, fetch, sequential-thinking) remain configured at user level and are not duplicated here.

## Verification commands

| Purpose | Command | Notes |
|---|---|---|
| Typecheck / static types | `npm run typecheck` | `tsc --noEmit` (strict) |
| Unit + component tests | `npm run test` | vitest, jsdom + fake-indexeddb |
| Tests with coverage | `npm run test:coverage` | 85% threshold on `src/lib` (see `vite.config.ts` coverage block) |
| ESLint | `npm run lint:eslint` | `eslint src --ext .ts,.tsx` |
| Prettier check | `npm run lint:prettier` | `prettier --check` on src |
| Production build + PWA | `npm run build` | runs `prebuild` seed + `vite build` |
| Full verify gate | `npm run verify` | typecheck + test + build |
| Full QC gate | `npm run qc` | lint + test + build + e2e |

## Design system & frontend skills (strict)

Installed skills (`.claude/skills/`, locked in `skills-lock.json`): `frontend-design`, `impeccable`, `web-design-guidelines`, `vercel-react-best-practices`. **All new features/UI work must follow them** (full rules in CLAUDE.md "Design & Frontend Skills — STRICT"). Theme single-source: `src/styles/tokens.css` (BD green/red OKLCH tokens, dark mode) + fluid type in `tailwind.config.js`. Guards: `lint:tokens`, `verify:contrast`, `verify:overflow` (320–1280px), `verify:text-overlap`, `verify:budget` (initial JS ≤170KB gzip — keep heavy deps like zod/xlsx/recharts out of the initial chunk; see `manualChunks` in `vite.config.ts`).

## Constraints

- **E2E (Playwright)** and **Lighthouse CI** run in GitHub Actions only (`.github/workflows/ci.yml`). Playwright browsers cannot be installed in this sandbox, so `npm run e2e` / `npm run gate` are not locally runnable here.
- `node_modules` is not installed; run `npm ci` before executing test/build commands locally. On npm ≥12 the remote `xlsx` tarball is blocked by default (`EALLOWREMOTE`) — verified working: `npm ci --allow-remote=all` (Termux, Node 24). Running a test subset fails the 85% coverage gate in `vite.config.ts`; add `--no-coverage` for targeted runs.
- Do not commit unless explicitly asked.

## Test conventions

- Unit tests live alongside source: `src/**/*.test.{ts,tsx}`.
- DB tests use `fake-indexeddb/auto` (global setup in `src/test/setup.ts`) and clear tables in `beforeEach`.
- New test files target previously-untouched modules: `schoolScope`, `factoryReset`, `importXlsx`, `AuthContext`, plus `calculations` edge cases.
- Component tests use `@testing-library/react`.

## Project structure

- `src/domain/` — pure logic (calculations, sync/outbox/conflict policy, RBAC policy)
- `src/repositories/` — Dexie repos (`outboxRepo`) + `supabaseSyncGateway` (raw fetch to PostgREST RPC, bounded timeout)
- `src/services/` — `syncService` coordinator (backoff/circuit-breaker/conflict), boundary schemas in `src/lib/boundarySchemas.ts`
- `src/lib/` — calculations, auth, backup, import (xlsx/json/csv), persistence, schoolScope, factoryReset, navigation, phone, encryptedBackup
- `supabase/migrations/` — 000001 RBAC/RLS (FORCED, deny-by-default), 000002 idempotency (`processed_ops`), 000003 `apply_sync_mutation` RPC; `supabase/tests/` — pgTAP (not run in CI, see above)
- `src/db/` — schema (Dexie v17, `APP_SUPPORTED_SCHEMA_VERSION` in `src/lib/bootPreflight.ts`), seed, snapshots, seedReal
- `src/pages/` — route pages (Dashboard, Roster, ReportCard, MtrTracking, Settings, Import, Login, Signup, …)
- `src/components/` — shared components (Layout, AppLogo, ProtectedRoute, ErrorBoundary, …)
- `tests/e2e/` — Playwright smoke, release-gate, accessibility, print-parity, navigation
- `docs/qc/` — QC baseline, screenshots, release readiness
