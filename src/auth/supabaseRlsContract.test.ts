import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ALL_ROLES } from "./policy";

const MIGRATION_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/20261129000001_rbac_rls.sql",
);
const PGTAP_PATH = path.resolve(
  __dirname,
  "../../supabase/tests/rbac_rls_test.sql",
);
const IDEM_MIGRATION_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/20261129000002_idempotency_op_id.sql",
);
const IDEM_PGTAP_PATH = path.resolve(
  __dirname,
  "../../supabase/tests/idempotency_test.sql",
);
const SYNC_MIGRATION_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/20261129000003_sync_outbox_rpc.sql",
);
const SYNC_REJECT_UNKNOWN_MIGRATION_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/20261224000001_sync_rpc_reject_unknown_entity.sql",
);
const SYNC_PGTAP_PATH = path.resolve(
  __dirname,
  "../../supabase/tests/outbox_sync_test.sql",
);

const TABLES = [
  "profiles",
  "schools",
  "grading_scale",
  "classes",
  "students",
  "attendance",
  "fln_phases",
  "mtr_records",
  "audit_logs",
] as const;

describe("Supabase RLS & Idempotency migration + pgTAP contract tests", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const pgTap = fs.readFileSync(PGTAP_PATH, "utf8");
  const idemSql = fs.readFileSync(IDEM_MIGRATION_PATH, "utf8");
  const idemPgTap = fs.readFileSync(IDEM_PGTAP_PATH, "utf8");
  const syncSql = fs.readFileSync(SYNC_MIGRATION_PATH, "utf8");
  const syncPgTap = fs.readFileSync(SYNC_PGTAP_PATH, "utf8");

  it("enables and forces deny-by-default RLS on every domain table without USING (true)", () => {
    for (const table of TABLES) {
      expect(sql).toMatch(
        new RegExp(
          `ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`,
          "i",
        ),
      );
      expect(sql).toMatch(
        new RegExp(
          `ALTER TABLE public\\.${table} FORCE ROW LEVEL SECURITY`,
          "i",
        ),
      );
    }

    // Never allow blanket permissive RLS policies
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sql).not.toMatch(/WITH CHECK\s*\(\s*true\s*\)/i);
  });

  it("defines all 4 roles, school_id checks, class scope helpers, and signup non-escalation trigger", () => {
    for (const role of ALL_ROLES) {
      expect(sql).toContain(`'${role}'`);
    }
    expect(sql).toContain("app.is_approved_member");
    expect(sql).toContain("app.has_class_access");
    expect(sql).toContain("trg_profiles_non_escalation");
    expect(sql).toContain("assigned_class_ids");
  });

  it("includes matching pgTAP assertions covering unauthenticated, cross-school, class scope, viewer, and escalation", () => {
    expect(pgTap).toContain("SELECT plan(14);");
    expect(pgTap).toContain("Unauthenticated reads 0 students");
    expect(pgTap).toContain("Teacher cannot read unassigned class 2");
    expect(pgTap).toContain("Viewer blocked from updating student");
    expect(pgTap).toContain(
      "Self-signup cannot set role=admin or approved=true",
    );
    expect(pgTap).toContain("Admin B isolated from school-a students");
  });

  it("enforces processed_ops UNIQUE(op_id), ON CONFLICT upserts, and natural-key uniqueness in migration 000002", () => {
    expect(idemSql).toMatch(
      /CREATE TABLE IF NOT EXISTS public\.processed_ops/i,
    );
    expect(idemSql).toMatch(/UNIQUE\s*\(\s*op_id\s*\)/i);
    expect(idemSql).toMatch(
      /ALTER TABLE public\.processed_ops ENABLE ROW LEVEL SECURITY/i,
    );
    expect(idemSql).toMatch(
      /ALTER TABLE public\.processed_ops FORCE ROW LEVEL SECURITY/i,
    );
    expect(idemSql).toMatch(/ON CONFLICT\s*\(\s*op_id\s*\)\s*DO NOTHING/i);
    expect(idemSql).toMatch(
      /ON CONFLICT\s*\(\s*school_id,\s*id\s*\)\s*DO UPDATE/i,
    );
    expect(idemSql).toMatch(
      /ON CONFLICT\s*\(\s*school_id,\s*student_id,\s*date\s*\)\s*DO UPDATE/i,
    );
    expect(idemSql).toContain("fln_phases_natural_uniq");
    expect(idemSql).toContain("mtr_records_natural_uniq");
    expect(idemPgTap).toContain("SELECT plan(6);");
    expect(idemPgTap).toContain("upsert_student_idempotent");
  });

  it("enforces optimistic version checks, tombstones, and apply_sync_mutation RPC in migration 000003", () => {
    expect(syncSql).toMatch(
      /CREATE OR REPLACE FUNCTION public\.apply_sync_mutation/i,
    );
    expect(syncSql).toContain("VERSION_CONFLICT");
    expect(syncSql).toContain("deleted_at");
    expect(syncSql).toContain("app.is_approved_member");
    expect(syncSql).toContain("app.has_class_access");
    expect(syncPgTap).toContain("SELECT plan(3);");
    expect(syncPgTap).toContain("apply_sync_mutation");
  });

  it("rejects unsupported sync entities instead of silently acknowledging them in migration 20261224000001", () => {
    const fixSql = fs.readFileSync(SYNC_REJECT_UNKNOWN_MIGRATION_PATH, "utf8");
    expect(fixSql).toContain("SET search_path = public, app, auth");
    expect(fixSql).toContain("UNSUPPORTED_SYNC_ENTITY");
    expect(fixSql).toContain("ERRCODE = '0A000'");
    expect(fixSql).not.toContain("'status', 'acknowledged'");
    expect(fixSql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.apply_sync_mutation.*TO authenticated/i,
    );
    expect(fixSql).not.toMatch(/TO\s+anon\b/i);
  });
});
