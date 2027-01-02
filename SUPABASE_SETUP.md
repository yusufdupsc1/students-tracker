# Supabase Setup Guide — students-tracker

This project is **offline-first**: IndexedDB (Dexie) is the source of truth and always works, even without Supabase. Supabase sync is additive — when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured, pending outbox items replicate to Supabase when the device comes online.

## Prerequisites

- A [Supabase](https://supabase.com) account
- Your Vercel project already deployed (you mentioned it is)

---

## Step 1 — Create the Supabase project

1. Log in to [supabase.com](https://supabase.com/dashboard)
2. **New Project** → choose organization, name it (e.g. `students-tracker`), pick a region near your users
3. Wait for the project to be ready (the dashboard will show it)

---

## Step 2 — Run the database migrations

In the Supabase dashboard, go to **SQL Editor** and run the three migration files in this exact order (copy/paste each):

1. `supabase/migrations/20261129000001_rbac_rls.sql`
   - Creates `app_role` enum, `profiles`, `schools`, `grading_scale`, `classes`, `students`, `attendance`, `fln_phases`, `mtr_records`, `audit_logs`
   - Enables FORCED RLS (deny-by-default) on every table
   - Creates security-definer helper functions (`app.current_school_id()`, `app.is_approved_member()`, etc.)

2. `supabase/migrations/20261129000002_idempotency_op_id.sql`
   - Adds natural-key unique constraints
   - Creates `public.processed_ops` ledger for idempotent retries
   - Creates `app.begin_idempotent_op()` helper

3. `supabase/migrations/20261129000003_sync_outbox_rpc.sql`
   - Adds `version` / `updated_at` / `deleted_at` columns to all synced tables
   - Creates `public.apply_sync_mutation(...)` RPC — the endpoint the client transport calls
   - Grants `EXECUTE` to `authenticated`

**Important:** Run them in order. Migration 3 depends on migration 2's `processed_ops` table.

---

## Step 3 — Get your Supabase credentials

1. In the Supabase dashboard, go to **Project Settings → API**
2. Copy:
   - **Project URL** → looks like `https://abcd1234.supabase.co`
   - **Project API Key** → the `anon public` key (starts with `eyJ...`)

---

## Step 4 — Configure environment variables

### Local development

Create `.env.local` from the template:

```bash
cp .env.example .env.local
```

Then edit `.env.local` and replace the placeholder values with your real Supabase URL and anon key.

`.env.local` is gitignored — it will never be committed.

### Vercel (production)

1. Go to your Vercel project dashboard → **Settings → Environment Variables**
2. Add two variables:
   - `VITE_SUPABASE_URL` = `https://your-project-ref.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `eyJ...your-anon-key...`
3. **Visibility must be `config` (public), NOT `secret`.** Because these variables use the `VITE_` prefix, Vite inlines them into the client bundle at build time so the browser can reach Supabase directly. Vercel rejects `visibility: secret` for `VITE_*` prefixed variables — set **Visibility: config** (or leave the default "Production, Preview, Development" with public visibility).
4. Set **Environment** to `Production` (and `Preview` if you use preview deployments)
5. **Redeploy** the production deployment so the new env vars are picked up

Vite only inlines `VITE_*` prefixed variables at build time, so redeploying is required after adding them.

---

## Step 5 — Verify sync is enabled

Open the app. The sync coordinator automatically detects the env vars:

- **Not configured:** `getState().configured === false`, sync reports `"unconfigured"` — local-only mode, fully functional
- **Configured:** `getState().configured === true`, the outbox drains to Supabase on the online timer and `window.online` events

You can confirm in the browser console: look for `[log] sync.transition` events with `fromStatus: "none" → toStatus: "pending"` when items are enqueued, and `→ "synced"` when they replicate.

---

## How offline-first sync works

| Scenario                                  | Behavior                                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device offline                            | All writes go to IndexedDB outbox (`status: "pending"`). App works normally.                                                                          |
| Device comes online                       | `window.online` triggers a jittered drain. Outbox items are pushed to Supabase via `apply_sync_mutation` RPC.                                         |
| Conflict (same row edited on two devices) | Server wins/loses per `resolveSyncConflictPolicy`. Unresolvable conflicts go to `syncConflicts` for manual resolution in the UI.                      |
| Network failure                           | Circuit breaker backs off; failed items retry with exponential backoff + jitter. After max attempts, items go to `dead` and can be replayed manually. |
| Tab crash mid-sync                        | `recoverInflight()` moves stuck `inflight` items back to `pending` on next start.                                                                     |

---

## Auth note

The app uses **local-only authentication** (PBKDF2 hashes in IndexedDB via `localAuth.ts`), not Supabase Auth. Supabase sync replicates data only — it does not handle login.

The `apply_sync_mutation` RPC uses `auth.uid()` for RLS (`SECURITY INVOKER`, granted to `authenticated` only). You must wire a real Supabase Auth session and pass the user's JWT via `getAccessToken` into `createSyncCoordinator` / `createSupabaseHttpTransport`. Without `getAccessToken`, the sync coordinator intentionally stays unconfigured (fail-closed) rather than sending the public anon key as a Bearer token.

**Never** weaken RLS to grant `anon` write access or authorize by a client-supplied `school_id` alone — that would allow anyone with the public anon key to modify any school's data.

---

## Files already in place (no changes needed)

- `src/repositories/supabaseSyncGateway.ts` — raw-fetch transport to Supabase PostGREST/RPC
- `src/services/syncService.ts` — sync coordinator (circuit breaker, backoff, conflict resolution)
- `src/repositories/outboxRepo.ts` — outbox state machine (pending → inflight → synced/failed/dead)
- `src/lib/boundarySchemas.ts` — env validation for `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
- `supabase/migrations/*.sql` — server-side schema, RLS, idempotency, sync RPC

---

## Troubleshooting

| Symptom                                    | Likely cause                                    | Fix                                                                                                           |
| ------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `configured: false` in sync state          | Env vars missing or wrong prefix                | Ensure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` start with `VITE_` and are set in Vercel + redeployed |
| `42501 Unauthorized school scope` from RPC | `auth.uid()` is null (no Supabase Auth session) | Create a `public.profiles` row with `id` matching a Supabase Auth user, or pass a JWT via `getAccessToken`    |
| Items stay `pending` / `failed`            | Network or Supabase unreachable                 | Check URL/key, Supabase project status, and browser console for `sync.transition` error logs                  |
| `VERSION_CONFLICT`                         | Same row edited on two devices                  | Resolve in the SyncStatusModal conflict UI (choose local or remote)                                           |
