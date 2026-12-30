#!/usr/bin/env bash
# Termux-ready Supabase Production Database Summary CLI
# Displays a clean, human-readable summary of all schools, users, records,
# realtime health, and recent audit activity directly in the terminal.
#
# Usage:
#   SUPABASE_ACCESS_TOKEN="sbp_..." bash scripts/supabase-summary.sh
#   SUPABASE_ACCESS_TOKEN="sbp_..." bash scripts/supabase-summary.sh --json
#
# Optional: save your token once in ~/.supabase_token (chmod 600) so you can run:
#   bash scripts/supabase-summary.sh

set -euo pipefail

PROJECT_REF="${SUPABASE_PROJECT_REF:-ubxkjajsqdsghiwleziz}"
API_URL="https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query"
JSON_MODE="${1:-}"

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ] && [ -f "$HOME/.supabase_token" ]; then
  SUPABASE_ACCESS_TOKEN=$(tr -d '[:space:]' < "$HOME/.supabase_token")
fi

if [ -z "${SUPABASE_ACCESS_TOKEN:-}" ]; then
  echo "❌ SUPABASE_ACCESS_TOKEN সেট করা নেই।"
  echo "👉 একবার চালান:"
  echo "   SUPABASE_ACCESS_TOKEN=\"sbp_your_token\" bash scripts/supabase-summary.sh"
  echo "   অথবা টোকেন সেভ করে রাখতে:"
  echo "   printf '%s' 'sbp_your_token' > ~/.supabase_token && chmod 600 ~/.supabase_token"
  exit 1
fi

SUMMARY_SQL=$(cat << 'SQL_EOF'
SELECT jsonb_build_object(
  'generated_at', NOW(),
  'database_size_mb', ROUND(pg_database_size(current_database())::numeric / 1048576.0, 2),
  'totals', jsonb_build_object(
    'schools', (SELECT COUNT(*) FROM public.schools),
    'active_schools', (SELECT COUNT(*) FROM public.schools s WHERE COALESCE((to_jsonb(s)->>'is_suspended')::boolean, FALSE) = FALSE),
    'suspended_schools', (SELECT COUNT(*) FROM public.schools s WHERE COALESCE((to_jsonb(s)->>'is_suspended')::boolean, FALSE) = TRUE),
    'active_students', (SELECT COUNT(*) FROM public.students WHERE deleted_at IS NULL),
    'deleted_students', (SELECT COUNT(*) FROM public.students WHERE deleted_at IS NOT NULL),
    'users', (SELECT COUNT(*) FROM public.profiles),
    'pending_users', (SELECT COUNT(*) FROM public.profiles WHERE approved = FALSE),
    'attendance', (SELECT COUNT(*) FROM public.attendance),
    'fln_phases', (SELECT COUNT(*) FROM public.fln_phases),
    'mtr_records', (SELECT COUNT(*) FROM public.mtr_records),
    'realtime_tables', (SELECT COUNT(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime')
  ),
  'schools', COALESCE((
    SELECT jsonb_agg(row_to_json(sc) ORDER BY sc.updated_at DESC)
    FROM (
      SELECT
        s.id,
        s.name,
        COALESCE(to_jsonb(s)->>'contact_email', '') AS contact_email,
        COALESCE(s.upazila, '') AS upazila,
        COALESCE(s.district, '') AS district,
        COALESCE((to_jsonb(s)->>'academic_year')::integer, 2027) AS year,
        CASE WHEN COALESCE((to_jsonb(s)->>'is_suspended')::boolean, FALSE) THEN 'SUSPENDED' ELSE 'ACTIVE' END AS status,
        (SELECT COUNT(*) FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL) AS students,
        (SELECT COUNT(*) FROM public.profiles p WHERE p.school_id = s.id) AS users,
        s.updated_at
      FROM public.schools s
    ) sc
  ), '[]'::jsonb),
  'users', COALESCE((
    SELECT jsonb_agg(row_to_json(u) ORDER BY u.created_at DESC)
    FROM (
      SELECT
        p.email,
        p.full_name,
        p.school_id,
        p.role,
        CASE WHEN p.approved THEN 'YES' ELSE 'PENDING' END AS approved,
        p.created_at
      FROM public.profiles p
    ) u
  ), '[]'::jsonb),
  'recent_audits', COALESCE((
    SELECT jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC)
    FROM (
      SELECT
        al.school_id,
        COALESCE(p.email, al.actor_id::text, 'system') AS actor,
        al.action,
        al.resource_type,
        al.created_at
      FROM public.audit_logs al
      LEFT JOIN public.profiles p ON p.id = al.actor_id
      ORDER BY al.created_at DESC
      LIMIT 8
    ) a
  ), '[]'::jsonb)
) AS summary;
SQL_EOF
)

PAYLOAD=$(SUMMARY_SQL="$SUMMARY_SQL" node -e 'console.log(JSON.stringify({ query: process.env.SUMMARY_SQL }));')
RESP_FILE=$(mktemp)
HTTP_CODE=$(curl -sS -o "$RESP_FILE" -w "%{http_code}" \
  -X POST "$API_URL" \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD")

if [ "$HTTP_CODE" -lt 200 ] || [ "$HTTP_CODE" -ge 300 ]; then
  echo "❌ Supabase query failed (HTTP ${HTTP_CODE}):"
  cat "$RESP_FILE"
  rm -f "$RESP_FILE"
  exit 1
fi

if [ "$JSON_MODE" = "--json" ]; then
  node -e '
    const fs = require("fs");
    const rows = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    console.log(JSON.stringify(rows[0]?.summary ?? rows, null, 2));
  ' "$RESP_FILE"
  rm -f "$RESP_FILE"
  exit 0
fi

node - "$RESP_FILE" << 'NODE_EOF'
const fs = require("fs");
const raw = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const s = raw?.[0]?.summary;
if (!s) {
  console.log("⚠️ No summary returned:", JSON.stringify(raw, null, 2));
  process.exit(0);
}

const t = s.totals || {};
console.log("\n============================================================");
console.log("  SUPABASE PRODUCTION DATABASE SUMMARY");
console.log(`  Generated: ${s.generated_at} | DB Size: ${s.database_size_mb} MB`);
console.log("============================================================");
console.log(
  `  Schools: ${t.schools ?? 0} (Active: ${t.active_schools ?? 0}, Suspended: ${t.suspended_schools ?? 0})`
);
console.log(
  `  Students: ${t.active_students ?? 0} active (Soft-deleted: ${t.deleted_students ?? 0})`
);
console.log(
  `  Users: ${t.users ?? 0} total (Pending approval: ${t.pending_users ?? 0})`
);
console.log(
  `  Records: Attendance=${t.attendance ?? 0} | FLN=${t.fln_phases ?? 0} | MTR=${t.mtr_records ?? 0}`
);
console.log(`  Realtime Publication Tables: ${t.realtime_tables ?? 0}`);

console.log("\n--- SCHOOLS (" + (s.schools?.length ?? 0) + ") ---");
for (const sc of s.schools || []) {
  const loc = [sc.upazila, sc.district].filter(Boolean).join(", ") || "—";
  console.log(
    `• [${sc.id}] ${sc.name} | Year:${sc.year} | ${sc.status} | Students:${sc.students} | Users:${sc.users} | ${loc}`
  );
}

console.log("\n--- USERS (" + (s.users?.length ?? 0) + ") ---");
for (const u of s.users || []) {
  console.log(
    `• ${u.email} (${u.full_name || "—"}) | School:${u.school_id} | Role:${u.role} | Approved:${u.approved}`
  );
}

if (Array.isArray(s.recent_audits) && s.recent_audits.length > 0) {
  console.log("\n--- RECENT AUDIT LOGS ---");
  for (const a of s.recent_audits) {
    console.log(
      `• ${String(a.created_at).slice(0, 19).replace("T", " ")} | [${a.school_id}] ${a.actor} -> ${a.action} (${a.resource_type})`
    );
  }
}
console.log("\n👉 Web Central Admin Panel: https://bdgps.vercel.app/login?returnTo=/app/master-admin\n");
NODE_EOF

rm -f "$RESP_FILE"
