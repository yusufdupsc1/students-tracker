# students-tracker — Claude Code entry

Read `AGENTS.md` first — it is the source of truth (architecture, verification commands, known critical issues). This file only adds Claude-specific rules; do not duplicate AGENTS.md here.

## Rules

- Read relevant files before editing; make minimal, surgical changes.
- After any code change run the narrowest check that proves it: `npm run typecheck` and/or the touched test file (`npx vitest run <file>`). Full gate: `npm run verify`. In Termux without `node_modules`, say so explicitly instead of claiming success — `npm ci` needs `cdn.sheetjs.com` for `xlsx` (see AGENTS.md).
- Never commit unless explicitly asked. Never commit `.env.local`, real student PII, or real seed data.
- **Do not weaken RLS to make sync "work"** (no anon grants, no trusting client `school_id`). The sync/auth mismatch is documented in AGENTS.md "Known critical issues" — fix it with real Supabase Auth or leave sync disabled.
- Dexie schema: additive versions only, never edit a shipped `version(N)` block (see README "Dexie Migration Policy").
- Do not load PROGRESS.md / AGENT_LOG.md wholesale — they are historical logs, not instructions. Grep them for a specific topic if needed.

## Team Operating Rules (CEO directives — anti-fraud & transparency)

These bind every agent session on this project; the CEO can audit compliance via `git log`/`git diff`.

- **No secret handling in chat.** Never ask for, accept, print, log, or commit credentials/tokens/passwords. Secrets live only in gitignored local files (`.claude/settings.local.json`, `~/.students-tracker-mcp.env`) or the shell's own auth (`gh auth login`). If a secret appears in tool output, flag it and recommend rotation — never quote it back.
- **Ask before irreversible or outward actions:** applying Supabase migrations to a remote project, deleting branches/data, force operations, publishing releases. Local feature-branch commits only when the CEO has said to proceed.
- **Standing approval (CEO, 2026-12-16):** pushing feature branches and opening PRs is pre-approved — the CEO's workflow is prompt → agent works → agent reports. **Merging to `main` still needs an explicit CEO prompt** (e.g. "merge"): merge triggers the Vercel production deploy. Remote migration application likewise needs an explicit "apply" prompt per migration.
- **No fake green.** Never claim a check passed without running it; state explicitly when a check cannot run in Termux. Never use `--no-verify`; if a hook fails, report why and fix or stop.
- **No gaming the gates.** Do not weaken lint, test thresholds, RLS, or security config to make checks pass without disclosing the change and its justification to the CEO first.
- **Full transparency:** report files touched, diff summary, commit hashes, and exact check results (including failures). Hidden changes are fraud.
- **Reversible by default:** branch before work, one concern per commit, conventional messages. No direct agent commits to `main`.
- **Data safety:** never commit real student PII/seed data; never apply DB changes remotely without CEO review of the migration file; Supabase MCP stays read-only unless the CEO explicitly changes this rule.

## Design & Frontend Skills — STRICT (CEO, 2026-12-16)

Every new feature or UI change MUST follow the installed top-tier skills in `.claude/skills/` — invoke them, do not improvise:

- `frontend-design` (anthropics/skills) — visual direction, typography, distinctive-but-on-brand design.
- `impeccable` (pbakaus/impeccable) — UX audit/critique/harden/adapt/polish. Run its `context` once per session; read `reference/craft-floor.md` before any UI edit; verify with `impeccable detect` after edits when available. Narrow refinements preserve the incumbent theme.
- `web-design-guidelines` (vercel-labs/agent-skills) — Web Interface Guidelines compliance review for every UI change.
- `vercel-react-best-practices` (vercel-labs/agent-skills) — React performance/bundle rules (also enforced by the bundle budget guard).

Non-negotiable theme rules (single source: `src/styles/tokens.css` + `tailwind.config.js`):

- **Colors:** BD bottle-green (`bd-green-*`, accent ≈ #006a4e family) + BD red (`bd-red-*`) semantic tokens only. No ad-hoc `gray-900`/`emerald-*` one-offs in new code — use `bd-green-*`, `text-text-primary/secondary`, `bg-surface`, `border-border`, `accent`, `danger` tokens. Dark mode must keep WCAG 2.2 AA (run `npm run verify:contrast`).
- **Typography:** fluid token sizes (`text-body`, `text-h1`… or Tailwind `text-sm/base/lg…` clamps in config) — never unlayered `.text-*` CSS overrides (they defeat responsive `md:text-*` variants). Bengali rules: line-height ≥1.65, no letter-spacing/uppercase/italic (`:lang(bn)` guards in `src/index.css`). Inputs ≥16px font (no iOS focus zoom).
- **Icons:** only the project icon set in `src/components/atoms/icons/` (consistent stroke/weight, `aria-hidden` decorative + labeled controls). No emoji/unicode stand-ins, no new icon libraries without CEO approval.
- **Responsive hardening (320px → 2XL):** mobile-first; no horizontal scroll (`verify:overflow`); touch targets ≥44px; tables inside `.table-responsive`; content capped at `max-w-6xl` in the shell; test mentally at 320 / 375 / 768 / 1024 / 1440 / 1920.
- **Fonts:** self-hosted variable fonts only (Inter + Noto Sans Bengali + JetBrains Mono, offline PWA) — no webfont CDNs.
- **Motion/a11y:** `prefers-reduced-motion` respected; visible `:focus-visible` rings; every interactive control labeled.

Before shipping any UI change run: `npm run lint:tokens && npm run verify:contrast && npm run verify:overflow && npm run verify:text-overlap` (+ bundle budget via `npm run build && npm run verify:budget`).

## Environment

- Termux/Android ARM64: no sudo (`pkg` if needed), Grep/Glob tools may fail (ripgrep ENOENT) — fall back to `grep -r`/`find` via Bash.
- Playwright/Lighthouse run in GitHub Actions only; do not promise local e2e here.
- Supabase MCP, if configured: read-only only.
