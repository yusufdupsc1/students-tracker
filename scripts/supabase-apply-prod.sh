#!/usr/bin/env bash
# Termux-friendly 1-shot script to apply production Supabase migrations
# directly via the Supabase Management API (zero ARM64 CLI binary issues).
#
# Usage in Termux (inside students-tracker):
#   SUPABASE_ACCESS_TOKEN="sbp_xxx..." bash scripts/supabase-apply-prod.sh
#
# Get a Personal Access Token once from:
#   https://supabase.com/dashboard/account/tokens

set -euo pipefail

PROJECT_REF="${SUPABASE_PROJECT_REF:-ubxkjajsqdsghiwleziz}"
API_URL="https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query"

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ] && [ -f "$HOME/.supabase_token" ]; then
  SUPABASE_ACCESS_TOKEN=$(tr -d '[:space:]' < "$HOME/.supabase_token")
fi

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "❌ SUPABASE_ACCESS_TOKEN সেট করা নেই।"
  echo "👉 https://supabase.com/dashboard/account/tokens থেকে একটি Personal Access Token (sbp_...) তৈরি করুন, তারপর চালান:"
  echo "   SUPABASE_ACCESS_TOKEN=\"sbp_your_token\" bash scripts/supabase-apply-prod.sh"
  exit 1
fi

MIGRATIONS=(
  "supabase/migrations/20261230000001_sync_rpc_clear_student_attendance.sql"
  "supabase/migrations/20261230000002_production_realtime_and_attendance_sync.sql"
  "supabase/migrations/20261231000001_master_admin_cockpit_and_multi_school_fix.sql"
  "supabase/migrations/20261231000002_master_delete_user_rpc.sql"
  "supabase/migrations/20261231000003_central_admin_isolation_and_school_email.sql"
  "supabase/migrations/20261231000004_photo_cap_public_schools_and_storage_quota.sql"
  "supabase/migrations/20261231000005_public_qr_verify_and_realtime_profiles.sql"
  "supabase/migrations/20261231000006_fix_seed_school_defaults_grading_scale.sql"
)

run_sql_file() {
  local file="$1"
  echo "▶ Applying ${file} to Supabase (${PROJECT_REF})..."
  local payload
  payload=$(node -e 'const fs=require("fs"); console.log(JSON.stringify({ query: fs.readFileSync(process.argv[1], "utf8") }));' "$file")
  local http_code
  local resp_file
  resp_file=$(mktemp)
  http_code=$(curl -sS -o "$resp_file" -w "%{http_code}" \
    -X POST "$API_URL" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "$payload")
  if [ "$http_code" -lt 200 ] || [ "$http_code" -ge 300 ]; then
    echo "❌ Failed (${http_code}) on ${file}:"
    cat "$resp_file"
    rm -f "$resp_file"
    exit 1
  fi
  rm -f "$resp_file"
  echo "✅ Applied ${file}"
}

for m in "${MIGRATIONS[@]}"; do
  if [ ! -f "$m" ]; then
    echo "❌ Migration file not found: $m"
    exit 1
  fi
  run_sql_file "$m"
done

if [ -n "${MASTER_ADMIN_PASSWORD:-}" ]; then
  echo "▶ Syncing Master Admin (yusufdupsc1@gmail.com) password in Supabase Auth..."
  PW_PAYLOAD=$(MASTER_ADMIN_PASSWORD="$MASTER_ADMIN_PASSWORD" node - << 'NODE_EOF'
const pw = process.env.MASTER_ADMIN_PASSWORD || "";
const escaped = pw.replace(/'/g, "''");
const sql = `SET search_path = extensions, public, auth;
UPDATE auth.users
SET encrypted_password = crypt('${escaped}', gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE LOWER(email) = 'yusufdupsc1@gmail.com';`;
console.log(JSON.stringify({ query: sql }));
NODE_EOF
)
  PW_RESP=$(mktemp)
  PW_CODE=$(curl -sS -o "$PW_RESP" -w "%{http_code}" \
    -X POST "$API_URL" \
    -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
    -H "Content-Type: application/json" \
    -d "$PW_PAYLOAD")
  if [ "$PW_CODE" -lt 200 ] || [ "$PW_CODE" -ge 300 ]; then
    echo "❌ Failed (${PW_CODE}) syncing Master Admin password:"
    cat "$PW_RESP"
    rm -f "$PW_RESP"
    exit 1
  fi
  rm -f "$PW_RESP"
  echo "✅ Master Admin password synced in Supabase Auth"
fi

if [ -n "${SCHOOL_ADMIN_PASSWORD:-}" ]; then
  echo "▶ Syncing School Admin (gpsbezkhonda@gmail.com) password in Supabase Auth..."
  SPW_PAYLOAD=$(SCHOOL_ADMIN_PASSWORD="$SCHOOL_ADMIN_PASSWORD" node - << 'NODE_EOF'
const pw = process.env.SCHOOL_ADMIN_PASSWORD || "";
const escaped = pw.replace(/'/g, "''");
const sql = `SET search_path = extensions, public, auth;
UPDATE auth.users
SET encrypted_password = crypt('${escaped}', gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE LOWER(email) = 'gpsbezkhonda@gmail.com';`;
console.log(JSON.stringify({ query: sql }));
NODE_EOF
)
  SPW_RESP=$(mktemp)
  SPW_CODE=$(curl -sS -o "$SPW_RESP" -w "%{http_code}"     -X POST "$API_URL"     -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}"     -H "Content-Type: application/json"     -d "$SPW_PAYLOAD")
  if [ "$SPW_CODE" -lt 200 ] || [ "$SPW_CODE" -ge 300 ]; then
    echo "❌ Failed (${SPW_CODE}) syncing School Admin password:"
    cat "$SPW_RESP"
    rm -f "$SPW_RESP"
    exit 1
  fi
  rm -f "$SPW_RESP"
  echo "✅ School Admin password synced in Supabase Auth"
fi

echo "▶ Verifying live database health (schools, students, attendance, realtime tables)..."
VERIFY_SQL="SELECT
  (SELECT COUNT(*) FROM public.schools) AS total_schools,
  (SELECT COUNT(*) FROM public.students WHERE deleted_at IS NULL) AS active_students,
  (SELECT COUNT(*) FROM public.students WHERE deleted_at IS NULL AND attendance IS NOT NULL) AS students_with_attendance,
  (SELECT COUNT(*) FROM public.attendance) AS attendance_rows,
  (SELECT COUNT(*) FROM public.fln_phases) AS fln_rows,
  (SELECT COUNT(*) FROM public.mtr_records) AS mtr_rows,
  (SELECT COUNT(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime') AS realtime_tables;"

VERIFY_PAYLOAD=$(node -e 'console.log(JSON.stringify({ query: process.argv[1] }));' "$VERIFY_SQL")
curl -sS -X POST "$API_URL" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$VERIFY_PAYLOAD"
echo ""
echo "🎉 Supabase production real-time & clean cache verification complete!"
