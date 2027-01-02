#!/usr/bin/env node
/**
 * Termux-friendly Supabase migration + Edge Function deployer.
 * Uses the Supabase Management API directly (no native supabase CLI binary needed).
 *
 * Usage:
 *   npm run db:deploy
 *   SUPABASE_ACCESS_TOKEN="sbp_..." npm run db:deploy
 *
 * Automatically reads ~/.supabase_token when SUPABASE_ACCESS_TOKEN is not set.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "ubxkjajsqdsghiwleziz";
const MIGRATION_FILES = process.argv[2]
  ? [process.argv[2]]
  : [
      "supabase/migrations/20270101000001_cloud_privileges_and_full_admin_control.sql",
      "supabase/migrations/20270101000002_school_cloud_sync_approval.sql",
      "supabase/migrations/20270101000003_cloud_pending_review_queue.sql",
      "supabase/migrations/20270102000001_teacher_default_class_scope.sql",
      "supabase/migrations/20270102000002_confirm_approved_user_emails.sql",
      "supabase/migrations/20270102000003_fix_master_repair_processed_ops.sql",
    ];
const FUNCTION_SLUG = "admin-user-sync";
const FUNCTION_FILE = `supabase/functions/${FUNCTION_SLUG}/index.ts`;

function resolveAccessToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN?.trim()) {
    return process.env.SUPABASE_ACCESS_TOKEN.trim();
  }
  const tokenPath = path.join(os.homedir(), ".supabase_token");
  if (fs.existsSync(tokenPath)) {
    return fs.readFileSync(tokenPath, "utf8").trim();
  }
  return "";
}

const token = resolveAccessToken();
if (!token) {
  console.error(
    "❌ SUPABASE_ACCESS_TOKEN পাওয়া যায়নি। ~/.supabase_token ফাইলে টোকেন সেভ করুন অথবা SUPABASE_ACCESS_TOKEN সেট করুন।",
  );
  process.exit(1);
}

for (const migrationFile of MIGRATION_FILES) {
  const sql = fs.readFileSync(migrationFile, "utf8");
  const r1 = await fetch(
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql }),
    },
  );
  if (!r1.ok) {
    console.error(
      `❌ SQL migration failed (${migrationFile}):`,
      r1.status,
      await r1.text(),
    );
    process.exit(1);
  }
  console.log(`✅ SQL migration applied (${migrationFile})`);
}

const code = fs.readFileSync(FUNCTION_FILE, "utf8");
const form = new FormData();
form.append(
  "metadata",
  JSON.stringify({
    entrypoint_path: "index.ts",
    name: FUNCTION_SLUG,
    verify_jwt: false,
  }),
);
form.append(
  "file",
  new Blob([code], { type: "application/typescript" }),
  "index.ts",
);

const r2 = await fetch(
  `https://api.supabase.com/v1/projects/${PROJECT_REF}/functions/deploy?slug=${FUNCTION_SLUG}`,
  {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  },
);
if (!r2.ok) {
  console.error("❌ Edge Function deploy failed:", r2.status, await r2.text());
  process.exit(1);
}
console.log(`✅ Edge Function ${FUNCTION_SLUG} deployed!`);
