-- Advisor hardening (Supabase database lints 0003 / 0011 / 0006):
--   1. auth_rls_initplan: wrap auth.uid() in (select ...) so it is evaluated
--      once per statement (InitPlan) instead of once per row.
--   2. function_search_path_mutable: pin search_path on the three SECURITY
--      INVOKER sync functions that lacked one (bodies are fully
--      schema-qualified: app.* / public.*, so fixing the path is safe).
--   3. multiple_permissive_policies: classes/grading_scale combined a broad
--      FOR ALL write policy with a separate SELECT policy; split the write
--      policy per command so SELECT has exactly one permissive policy.
--      Semantics preserved: the old FOR ALL USING clause was a strict subset
--      of the SELECT policy (classes: app.has_class_access already returns
--      TRUE for admin/head_teacher/viewer members; grading_scale:
--      app.is_approved_member is the SELECT condition), so no principal
--      loses or gains access. RLS is NOT weakened.
-- Not fixed here: unused_index on idx_processed_ops_expires_at — the index
-- backs expiry cleanup of processed_ops and the table is currently empty,
-- so "never used" is not evidence it is unneeded.
-- NOTE: authored read-only via MCP analysis; apply deliberately with
-- `supabase db push` (or the SQL editor) after review, then re-run advisors.

BEGIN;

-- ── 2. Pin search_path on sync RPC helpers (were: unset → mutable) ──
ALTER FUNCTION app.upsert_student_idempotent(
  uuid, text, text, integer, integer, text, jsonb, jsonb, text
) SET search_path = public, app, auth;

ALTER FUNCTION app.upsert_attendance_idempotent(
  uuid, text, text, text, integer, date, text, text
) SET search_path = public, app, auth;

ALTER FUNCTION public.apply_sync_mutation(
  uuid, text, text, text, integer, text, integer, jsonb
) SET search_path = public, app, auth;

-- ── 1. InitPlan wrap: (select auth.uid()) instead of auth.uid() ──
DROP POLICY profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (
    id = (select auth.uid())
    OR (
      app.is_approved_member(school_id)
      AND app.current_role() IN ('admin', 'head_teacher')
    )
  );

DROP POLICY profiles_insert_self_or_admin ON public.profiles;
CREATE POLICY profiles_insert_self_or_admin ON public.profiles
  FOR INSERT WITH CHECK (
    (id = (select auth.uid()) AND role = 'teacher' AND approved = FALSE AND assigned_class_ids = '{}'::INTEGER[])
    OR (app.is_approved_member(school_id) AND app.current_role() = 'admin')
  );

DROP POLICY profiles_delete_admin ON public.profiles;
CREATE POLICY profiles_delete_admin ON public.profiles
  FOR DELETE USING (
    app.is_approved_member(school_id)
    AND app.current_role() = 'admin'
    AND id <> (select auth.uid())
  );

DROP POLICY audit_logs_insert ON public.audit_logs;
CREATE POLICY audit_logs_insert ON public.audit_logs
  FOR INSERT WITH CHECK (
    app.is_approved_member(school_id)
    AND actor_id = (select auth.uid())
    AND actor_role = app.current_role()
  );

DROP POLICY processed_ops_insert_policy ON public.processed_ops;
CREATE POLICY processed_ops_insert_policy ON public.processed_ops
  FOR INSERT
  WITH CHECK (
    app.is_approved_member(school_id)
    AND actor_id = (select auth.uid())
  );

-- ── 3. Split FOR ALL write policies (remove SELECT overlap) ──
DROP POLICY grading_scale_write ON public.grading_scale;
CREATE POLICY grading_scale_insert ON public.grading_scale
  FOR INSERT WITH CHECK (
    app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher')
  );
CREATE POLICY grading_scale_update ON public.grading_scale
  FOR UPDATE
  USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'))
  WITH CHECK (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));
CREATE POLICY grading_scale_delete ON public.grading_scale
  FOR DELETE USING (
    app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher')
  );

DROP POLICY classes_write ON public.classes;
CREATE POLICY classes_insert ON public.classes
  FOR INSERT WITH CHECK (
    app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher')
  );
CREATE POLICY classes_update ON public.classes
  FOR UPDATE
  USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'))
  WITH CHECK (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));
CREATE POLICY classes_delete ON public.classes
  FOR DELETE USING (
    app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher')
  );

COMMIT;
