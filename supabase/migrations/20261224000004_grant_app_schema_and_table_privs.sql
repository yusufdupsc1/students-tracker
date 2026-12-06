-- Fix HTTP 403 (`permission denied for schema app`, SQLSTATE 42501) on live
-- `public.apply_sync_mutation` RPC calls by granting `authenticated` USAGE on
-- schema `app`, explicit table privileges (RLS remains ENABLED and FORCED on
-- every table), and an UPDATE RLS policy on `public.processed_ops` so
-- `apply_sync_mutation` can persist its cached idempotency result.

BEGIN;

GRANT USAGE ON SCHEMA app TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.schools,
  public.grading_scale,
  public.classes,
  public.students,
  public.attendance,
  public.fln_phases,
  public.mtr_records,
  public.processed_ops
TO authenticated;

GRANT SELECT, INSERT ON public.audit_logs TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Allow authenticated callers to update their own school-scoped processed_ops row
-- (required by `UPDATE public.processed_ops SET result = v_result` inside apply_sync_mutation).
DROP POLICY IF EXISTS processed_ops_update_policy ON public.processed_ops;
CREATE POLICY processed_ops_update_policy ON public.processed_ops
  FOR UPDATE
  USING (
    app.is_approved_member(school_id)
    AND actor_id = (select auth.uid())
  )
  WITH CHECK (
    app.is_approved_member(school_id)
    AND actor_id = (select auth.uid())
  );

-- Re-verify EXECUTE grants on app.* helpers & sync RPC
GRANT EXECUTE ON FUNCTION app.current_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION app.current_role() TO authenticated;
GRANT EXECUTE ON FUNCTION app.is_approved_member(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION app.has_class_access(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION app.begin_idempotent_op(UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_sync_mutation(UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER, JSONB) TO authenticated;

COMMIT;
