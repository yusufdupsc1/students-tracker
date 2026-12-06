-- v2.64: Supabase Performance Hardening, Delta-Sync Indexes & Batch Sync RPC
-- Additive, idempotent, zero-downtime migration safe for live production.
-- Apply via Supabase CLI: `supabase db push`

BEGIN;

-- ── 1. High-ROI Composite & Covering Indexes ─────────────────────────────────
-- Covering index on public.profiles(id) so RLS helpers (`app.is_approved_member`,
-- `app.has_class_access`, `app.current_school_id`, `app.current_role`) resolve
-- via sub-millisecond Index-Only Scans on every PostgREST / RPC call.
CREATE INDEX IF NOT EXISTS idx_profiles_id_rls_cover
  ON public.profiles (id)
  INCLUDE (school_id, role, approved, assigned_class_ids);

CREATE INDEX IF NOT EXISTS idx_profiles_school_role_approved
  ON public.profiles (school_id, role, approved);

-- Incremental delta-sync indexes (`school_id = $1 AND updated_at > $2`)
CREATE INDEX IF NOT EXISTS idx_students_school_updated_at
  ON public.students (school_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_students_school_class_active
  ON public.students (school_id, class_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_school_updated_at
  ON public.attendance (school_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_school_class_date
  ON public.attendance (school_id, class_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_fln_phases_school_updated_at
  ON public.fln_phases (school_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_mtr_records_school_updated_at
  ON public.mtr_records (school_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_created_at
  ON public.audit_logs (school_id, created_at DESC);

-- ── 2. RLS Helper InitPlan Optimization ((SELECT auth.uid())) ────────────────
CREATE OR REPLACE FUNCTION app.current_school_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.approved = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.current_role()
RETURNS app.app_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = (SELECT auth.uid()) AND p.approved = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.is_approved_member(target_school_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.approved = TRUE
      AND p.school_id = target_school_id
  );
$$;

CREATE OR REPLACE FUNCTION app.has_class_access(target_school_id TEXT, target_class_id INTEGER)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.approved = TRUE
      AND p.school_id = target_school_id
      AND (
        p.role IN ('admin', 'head_teacher', 'viewer')
        OR (p.role = 'teacher' AND target_class_id = ANY(p.assigned_class_ids))
      )
  );
$$;

REVOKE ALL ON FUNCTION app.current_school_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.current_school_id() TO authenticated;

REVOKE ALL ON FUNCTION app.current_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.current_role() TO authenticated;

REVOKE ALL ON FUNCTION app.is_approved_member(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.is_approved_member(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION app.has_class_access(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.has_class_access(TEXT, INTEGER) TO authenticated;

-- ── 3. Single-Round-Trip Batch Sync RPC (up to 50 ops per HTTP request) ──────
-- Processes each op inside an isolated subtransaction savepoint so a single
-- VERSION_CONFLICT or constraint error never rolls back sibling mutations.
CREATE OR REPLACE FUNCTION public.apply_sync_batch(
  p_ops JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, app, auth
AS $$
DECLARE
  v_item JSONB;
  v_op_id UUID;
  v_school_id TEXT;
  v_entity TEXT;
  v_entity_id TEXT;
  v_class_id INTEGER;
  v_operation TEXT;
  v_base_version INTEGER;
  v_payload JSONB;
  v_res JSONB;
  v_results JSONB := '[]'::JSONB;
  v_count INTEGER := 0;
  v_sqlstate TEXT;
  v_msg TEXT;
  v_detail TEXT;
BEGIN
  IF p_ops IS NULL OR jsonb_typeof(p_ops) <> 'array' THEN
    RAISE EXCEPTION 'p_ops must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_ops) > 50 THEN
    RAISE EXCEPTION 'Batch size exceeds maximum of 50 operations'
      USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_ops)
  LOOP
    v_count := v_count + 1;
    BEGIN
      v_op_id := (v_item->>'opId')::UUID;
      v_school_id := v_item->>'schoolId';
      v_entity := v_item->>'entity';
      v_entity_id := v_item->>'entityId';
      v_class_id := NULLIF(v_item->>'classId', '')::INTEGER;
      v_operation := COALESCE(NULLIF(v_item->>'operation', ''), 'upsert');
      v_base_version := NULLIF(v_item->>'baseVersion', '')::INTEGER;
      v_payload := COALESCE(v_item->'payload', '{}'::JSONB);

      v_res := public.apply_sync_mutation(
        v_op_id,
        v_school_id,
        v_entity,
        v_entity_id,
        v_class_id,
        v_operation,
        v_base_version,
        v_payload
      );

      v_results := v_results || jsonb_build_array(
        jsonb_build_object(
          'opId', v_op_id,
          'ok', TRUE,
          'result', v_res
        )
      );
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS
        v_sqlstate = RETURNED_SQLSTATE,
        v_msg = MESSAGE_TEXT,
        v_detail = PG_EXCEPTION_DETAIL;

      v_results := v_results || jsonb_build_array(
        jsonb_build_object(
          'opId', COALESCE(v_item->>'opId', ''),
          'ok', FALSE,
          'sqlState', v_sqlstate,
          'code', CASE
            WHEN v_detail = 'VERSION_CONFLICT' OR POSITION('VERSION_CONFLICT' IN COALESCE(v_msg, '')) > 0
              THEN 'VERSION_CONFLICT'
            ELSE v_sqlstate
          END,
          'message', COALESCE(v_msg, 'Sync batch item failed'),
          'details', NULLIF(v_detail, '')
        )
      );
    END;
  END LOOP;

  RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_sync_batch(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_sync_batch(JSONB) TO authenticated;

-- ── 4. Bounded Cleanup Helper for Expired Idempotency Records ────────────────
CREATE OR REPLACE FUNCTION app.prune_expired_processed_ops(
  p_batch_limit INTEGER DEFAULT 5000
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app
AS $$
DECLARE
  v_deleted INTEGER := 0;
BEGIN
  WITH doomed AS (
    SELECT ctid
    FROM public.processed_ops
    WHERE expires_at < NOW()
    LIMIT GREATEST(1, LEAST(COALESCE(p_batch_limit, 5000), 20000))
  )
  DELETE FROM public.processed_ops p
  USING doomed d
  WHERE p.ctid = d.ctid;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION app.prune_expired_processed_ops(INTEGER) FROM PUBLIC, anon, authenticated;

-- Perform one-time bounded cleanup of already-expired rows on deploy
SELECT app.prune_expired_processed_ops(5000);

COMMIT;
