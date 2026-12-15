# students-tracker — Claude Code entry

Read `AGENTS.md` first — it is the source of truth (architecture, verification commands, known critical issues). This file only adds Claude-specific rules; do not duplicate AGENTS.md here.

## Rules

- Read relevant files before editing; make minimal, surgical changes.
- After any code change run the narrowest check that proves it: `npm run typecheck` and/or the touched test file (`npx vitest run <file>`). Full gate: `npm run verify`. In Termux without `node_modules`, say so explicitly instead of claiming success — `npm ci` needs `cdn.sheetjs.com` for `xlsx` (see AGENTS.md).
- Never commit unless explicitly asked. Never commit `.env.local`, real student PII, or real seed data.
- **Do not weaken RLS to make sync "work"** (no anon grants, no trusting client `school_id`). The sync/auth mismatch is documented in AGENTS.md "Known critical issues" — fix it with real Supabase Auth or leave sync disabled.
- Dexie schema: additive versions only, never edit a shipped `version(N)` block (see README "Dexie Migration Policy").
- Do not load PROGRESS.md / AGENT_LOG.md wholesale — they are historical logs, not instructions. Grep them for a specific topic if needed.

## Environment

- Termux/Android ARM64: no sudo (`pkg` if needed), Grep/Glob tools may fail (ripgrep ENOENT) — fall back to `grep -r`/`find` via Bash.
- Playwright/Lighthouse run in GitHub Actions only; do not promise local e2e here.
- Supabase MCP, if configured: read-only only.
