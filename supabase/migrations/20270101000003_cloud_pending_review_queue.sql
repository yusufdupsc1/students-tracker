-- Cross-Device Cloud Review Queue for Teacher / Head Teacher Submissions (v4.0.0)
-- 1. Creates `public.school_pending_submissions` so Head Teachers and Assistant
--    Teachers working on their own phones can submit student, marks, attendance,
--    FLN, and MTR edits to a cloud staging queue strictly scoped to their school.
-- 2. School Admins review and approve/reject submissions from their own phone via
--    `approve_pending_submissions()` / `reject_pending_submissions()`, which
--    atomically applies each approved mutation through `apply_sync_mutation()`.
-- 3. Central System Admin (`app.is_master_admin()`) has full visibility and
--    override approval/rejection control across all schools.

BEGIN;

CREATE TABLE IF NOT EXISTS public.school_pending_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  op_id UUID NOT NULL UNIQUE,
  school_id TEXT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submitted_by_name TEXT NOT NULL DEFAULT '',
  submitted_by_email TEXT NOT NULL DEFAULT '',
  submitted_by_role TEXT NOT NULL DEFAULT 'teacher',
  entity TEXT NOT NULL CHECK (entity IN ('student', 'marks', 'attendance', 'fln', 'mtr', 'school')),
  entity_id TEXT NOT NULL,
  class_id INTEGER DEFAULT NULL,
  operation TEXT NOT NULL DEFAULT 'upsert' CHECK (operation IN ('upsert', 'delete')),
  base_version INTEGER DEFAULT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ DEFAULT NULL,
  review_note TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pending_submissions_school_status
  ON public.school_pending_submissions (school_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pending_submissions_submitter
  ON public.school_pending_submissions (submitted_by, status, created_at DESC);

ALTER TABLE public.school_pending_submissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pending_submissions_select ON public.school_pending_submissions;
CREATE POLICY pending_submissions_select ON public.school_pending_submissions
  FOR SELECT
  USING (
    app.is_master_admin()
    OR app.is_approved_member(school_id)
  );

DROP POLICY IF EXISTS pending_submissions_insert ON public.school_pending_submissions;
CREATE POLICY pending_submissions_insert ON public.school_pending_submissions
  FOR INSERT
  WITH CHECK (
    app.is_approved_member(school_id)
    AND submitted_by = (SELECT auth.uid())
    AND status = 'pending'
  );

DROP POLICY IF EXISTS pending_submissions_admin_update ON public.school_pending_submissions;
CREATE POLICY pending_submissions_admin_update ON public.school_pending_submissions
  FOR UPDATE
  USING (
    app.is_master_admin()
    OR (app.is_approved_member(school_id) AND app.current_role() = 'admin'::app.app_role)
  )
  WITH CHECK (
    app.is_master_admin()
    OR (app.is_approved_member(school_id) AND app.current_role() = 'admin'::app.app_role)
  );

DROP POLICY IF EXISTS pending_submissions_admin_delete ON public.school_pending_submissions;
CREATE POLICY pending_submissions_admin_delete ON public.school_pending_submissions
  FOR DELETE
  USING (
    app.is_master_admin()
    OR (app.is_approved_member(school_id) AND app.current_role() = 'admin'::app.app_role)
  );

-- ── 1. Teacher / Head Teacher Batch Submit RPC ──────────────────────────────
CREATE OR REPLACE FUNCTION public.submit_pending_review_batch(
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile RECORD;
  v_item JSONB;
  v_op_id UUID;
  v_entity TEXT;
  v_entity_id TEXT;
  v_class_id INTEGER;
  v_operation TEXT;
  v_base_version INTEGER;
  v_payload JSONB;
  v_summary TEXT;
  v_submitted INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT id, school_id, full_name, email, role::TEXT AS role, approved
  INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  LIMIT 1;

  IF v_profile IS NULL OR v_profile.approved IS NOT TRUE THEN
    RAISE EXCEPTION 'Approved school profile required' USING ERRCODE = '42501';
  END IF;

  IF v_profile.school_id IS NULL OR v_profile.school_id = '__central__' THEN
    RAISE EXCEPTION 'Invalid school scope' USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Batch size exceeds maximum of 100 items' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_op_id := (v_item->>'opId')::UUID;
    v_entity := COALESCE(v_item->>'entity', '');
    v_entity_id := COALESCE(v_item->>'entityId', '');
    v_class_id := NULLIF(v_item->>'classId', '')::INTEGER;
    v_operation := COALESCE(NULLIF(v_item->>'operation', ''), 'upsert');
    v_base_version := NULLIF(v_item->>'baseVersion', '')::INTEGER;
    v_payload := COALESCE(v_item->'payload', '{}'::JSONB);
    v_summary := LEFT(COALESCE(v_item->>'summary', ''), 240);

    IF v_entity NOT IN ('student', 'marks', 'attendance', 'fln', 'mtr', 'school') THEN
      CONTINUE;
    END IF;
    IF v_operation NOT IN ('upsert', 'delete') THEN
      CONTINUE;
    END IF;

    IF v_entity IN ('student', 'marks', 'attendance', 'fln', 'mtr') AND v_class_id IS NOT NULL THEN
      IF NOT app.has_class_access(v_profile.school_id, v_class_id) THEN
        RAISE EXCEPTION 'Forbidden class scope % for school %', v_class_id, v_profile.school_id
          USING ERRCODE = '42501';
      END IF;
    END IF;

    INSERT INTO public.school_pending_submissions (
      op_id,
      school_id,
      submitted_by,
      submitted_by_name,
      submitted_by_email,
      submitted_by_role,
      entity,
      entity_id,
      class_id,
      operation,
      base_version,
      payload,
      summary,
      status,
      updated_at
    )
    VALUES (
      v_op_id,
      v_profile.school_id,
      v_uid,
      COALESCE(v_profile.full_name, ''),
      COALESCE(v_profile.email, ''),
      COALESCE(v_profile.role, 'teacher'),
      v_entity,
      v_entity_id,
      v_class_id,
      v_operation,
      v_base_version,
      v_payload,
      v_summary,
      'pending',
      NOW()
    )
    ON CONFLICT (op_id) DO UPDATE
    SET
      payload = EXCLUDED.payload,
      summary = EXCLUDED.summary,
      base_version = EXCLUDED.base_version,
      updated_at = NOW()
    WHERE public.school_pending_submissions.status = 'pending';

    v_submitted := v_submitted + 1;
  END LOOP;

  RETURN jsonb_build_object('submitted', v_submitted);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_pending_review_batch(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_pending_review_batch(JSONB) TO authenticated;

-- ── 2. List Pending Submissions RPC (School Admin OR Central Admin) ─────────
CREATE OR REPLACE FUNCTION public.list_pending_submissions(
  p_school_id TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'pending'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_is_master BOOLEAN := app.is_master_admin();
  v_caller_school TEXT := app.current_school_id();
  v_caller_role app.app_role := app.current_role();
  v_target_school TEXT;
  v_rows JSONB;
BEGIN
  IF v_is_master THEN
    v_target_school := NULLIF(BTRIM(COALESCE(p_school_id, '')), '');
  ELSE
    IF v_caller_school IS NULL OR NOT app.is_approved_member(v_caller_school) THEN
      RAISE EXCEPTION 'Forbidden: Approved school member required' USING ERRCODE = '42501';
    END IF;
    v_target_school := v_caller_school;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.created_at DESC), '[]'::JSONB)
  INTO v_rows
  FROM (
    SELECT
      sub.id,
      sub.op_id,
      sub.school_id,
      COALESCE(s.name, sub.school_id) AS school_name,
      sub.submitted_by,
      sub.submitted_by_name,
      sub.submitted_by_email,
      sub.submitted_by_role,
      sub.entity,
      sub.entity_id,
      sub.class_id,
      sub.operation,
      sub.base_version,
      sub.payload,
      sub.summary,
      sub.status,
      sub.reviewed_by,
      sub.reviewed_at,
      sub.review_note,
      sub.created_at,
      sub.updated_at
    FROM public.school_pending_submissions sub
    LEFT JOIN public.schools s ON s.id = sub.school_id
    WHERE (v_target_school IS NULL OR sub.school_id = v_target_school)
      AND (p_status IS NULL OR p_status = 'all' OR sub.status = p_status)
      AND (
        v_is_master
        OR v_caller_role = 'admin'::app.app_role
        OR sub.submitted_by = auth.uid()
      )
    ORDER BY sub.created_at DESC
    LIMIT 200
  ) r;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.list_pending_submissions(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_pending_submissions(TEXT, TEXT) TO authenticated;

-- ── 3. Approve & Publish Pending Submissions RPC ────────────────────────────
CREATE OR REPLACE FUNCTION public.approve_pending_submissions(
  p_submission_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_is_master BOOLEAN := app.is_master_admin();
  v_sub RECORD;
  v_approved INTEGER := 0;
  v_failed JSONB := '[]'::JSONB;
  v_msg TEXT;
BEGIN
  IF p_submission_ids IS NULL OR COALESCE(array_length(p_submission_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('approved', 0, 'failed', '[]'::JSONB);
  END IF;

  FOR v_sub IN
    SELECT *
    FROM public.school_pending_submissions
    WHERE id = ANY(p_submission_ids)
      AND status = 'pending'
    ORDER BY created_at ASC
  LOOP
    IF NOT v_is_master THEN
      IF NOT (app.is_approved_member(v_sub.school_id) AND app.current_role() = 'admin'::app.app_role) THEN
        v_failed := v_failed || jsonb_build_array(jsonb_build_object('id', v_sub.id, 'error', 'Forbidden: School Admin required'));
        CONTINUE;
      END IF;
      IF NOT app.is_school_sync_approved(v_sub.school_id) THEN
        v_failed := v_failed || jsonb_build_array(jsonb_build_object('id', v_sub.id, 'error', 'SCHOOL_SYNC_NOT_APPROVED'));
        CONTINUE;
      END IF;
    END IF;

    BEGIN
      PERFORM public.apply_sync_mutation(
        v_sub.op_id,
        v_sub.school_id,
        v_sub.entity,
        v_sub.entity_id,
        v_sub.class_id,
        v_sub.operation,
        v_sub.base_version,
        v_sub.payload
      );

      UPDATE public.school_pending_submissions
      SET
        status = 'approved',
        reviewed_by = auth.uid(),
        reviewed_at = NOW(),
        updated_at = NOW()
      WHERE id = v_sub.id;

      INSERT INTO public.audit_logs (school_id, actor_id, action, resource_type, resource_id, after_state)
      VALUES (
        v_sub.school_id,
        auth.uid(),
        'approve_submission',
        v_sub.entity,
        v_sub.entity_id,
        jsonb_build_object('submission_id', v_sub.id, 'submitted_by', v_sub.submitted_by_email)
      );

      v_approved := v_approved + 1;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
      v_failed := v_failed || jsonb_build_array(jsonb_build_object('id', v_sub.id, 'error', COALESCE(v_msg, 'Sync apply failed')));
    END;
  END LOOP;

  RETURN jsonb_build_object('approved', v_approved, 'failed', v_failed);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_pending_submissions(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_pending_submissions(UUID[]) TO authenticated;

-- ── 4. Reject Pending Submissions RPC ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reject_pending_submissions(
  p_submission_ids UUID[],
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_is_master BOOLEAN := app.is_master_admin();
  v_sub RECORD;
  v_rejected INTEGER := 0;
BEGIN
  IF p_submission_ids IS NULL OR COALESCE(array_length(p_submission_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object('rejected', 0);
  END IF;

  FOR v_sub IN
    SELECT *
    FROM public.school_pending_submissions
    WHERE id = ANY(p_submission_ids)
      AND status = 'pending'
  LOOP
    IF NOT v_is_master THEN
      IF NOT (app.is_approved_member(v_sub.school_id) AND app.current_role() = 'admin'::app.app_role) THEN
        CONTINUE;
      END IF;
    END IF;

    UPDATE public.school_pending_submissions
    SET
      status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = NOW(),
      review_note = LEFT(COALESCE(p_note, ''), 300),
      updated_at = NOW()
    WHERE id = v_sub.id;

    INSERT INTO public.audit_logs (school_id, actor_id, action, resource_type, resource_id, after_state)
    VALUES (
      v_sub.school_id,
      auth.uid(),
      'reject_submission',
      v_sub.entity,
      v_sub.entity_id,
      jsonb_build_object('submission_id', v_sub.id, 'note', LEFT(COALESCE(p_note, ''), 300))
    );

    v_rejected := v_rejected + 1;
  END LOOP;

  RETURN jsonb_build_object('rejected', v_rejected);
END;
$$;

REVOKE ALL ON FUNCTION public.reject_pending_submissions(UUID[], TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_pending_submissions(UUID[], TEXT) TO authenticated;

-- Ensure Central Admin bypasses app.is_approved_member when approving another school's submission
CREATE OR REPLACE FUNCTION app.is_approved_member(target_school_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    app.is_master_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.approved = TRUE
        AND p.school_id = target_school_id
    );
$$;

-- Upgrade master_get_cockpit_overview() to include pending_submissions counts
CREATE OR REPLACE FUNCTION public.master_get_cockpit_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_schools JSONB;
  v_users JSONB;
  v_audits JSONB;
  v_telemetry JSONB;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY (t.cloud_sync_approved = TRUE), (t.id <> 'school'), t.updated_at DESC), '[]'::JSONB)
  INTO v_schools
  FROM (
    SELECT
      s.id,
      s.name,
      COALESCE(s.emis, '') AS emis,
      COALESCE(s.contact_email, '') AS contact_email,
      COALESCE(s.village, '') AS village,
      COALESCE(s.post_office, '') AS post_office,
      COALESCE(s.upazila, '') AS upazila,
      COALESCE(s.district, '') AS district,
      s.academic_year,
      COALESCE(s.is_suspended, FALSE) AS is_suspended,
      COALESCE(s.cloud_sync_approved, FALSE) AS cloud_sync_approved,
      s.version,
      s.updated_at,
      (SELECT COUNT(*)::INTEGER FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL) AS student_count,
      (SELECT COUNT(*)::INTEGER FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL AND st.photo_url IS NOT NULL AND st.photo_url <> '') AS photo_count,
      ROUND((
        COALESCE((SELECT SUM(char_length(st.photo_url)) FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL AND st.photo_url IS NOT NULL), 0)
        + COALESCE(char_length(s.head_teacher_signature_url), 0)
        + COALESCE(char_length(s.school_seal_url), 0)
      )::NUMERIC * 0.75 / 1024.0, 1) AS media_kb,
      (SELECT COUNT(*)::INTEGER FROM public.profiles pr WHERE pr.school_id = s.id) AS user_count,
      (SELECT COUNT(*)::INTEGER FROM public.attendance at WHERE at.school_id = s.id) AS attendance_count,
      (SELECT COUNT(*)::INTEGER FROM public.fln_phases fl WHERE fl.school_id = s.id) AS fln_count,
      (SELECT COUNT(*)::INTEGER FROM public.mtr_records mt WHERE mt.school_id = s.id) AS mtr_count,
      (SELECT COUNT(*)::INTEGER FROM public.school_pending_submissions ps WHERE ps.school_id = s.id AND ps.status = 'pending') AS pending_submissions
    FROM public.schools s
    WHERE s.id <> '__central__'
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(u) ORDER BY u.created_at DESC), '[]'::JSONB)
  INTO v_users
  FROM (
    SELECT
      p.id,
      p.school_id,
      COALESCE(
        s.name,
        CASE
          WHEN p.school_id = '__central__' THEN 'সেন্ট্রাল অ্যাডমিনিস্ট্রেশন (সকল বিদ্যালয়)'
          ELSE p.school_id
        END
      ) AS school_name,
      p.email,
      p.full_name,
      p.role::TEXT AS role,
      p.approved,
      p.assigned_class_ids,
      p.custom_privileges,
      p.created_at,
      p.updated_at
    FROM public.profiles p
    LEFT JOIN public.schools s ON s.id = p.school_id
  ) u;

  SELECT COALESCE(jsonb_agg(row_to_json(a) ORDER BY a.created_at DESC), '[]'::JSONB)
  INTO v_audits
  FROM (
    SELECT
      al.id,
      al.school_id,
      COALESCE(p.email, al.actor_id::TEXT) AS actor_email,
      al.action,
      al.resource_type,
      al.resource_id,
      al.created_at
    FROM public.audit_logs al
    LEFT JOIN public.profiles p ON p.id = al.actor_id
    ORDER BY al.created_at DESC
    LIMIT 40
  ) a;

  SELECT jsonb_build_object(
    'total_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE id <> '__central__'),
    'active_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE id <> '__central__' AND COALESCE(is_suspended, FALSE) = FALSE),
    'suspended_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE id <> '__central__' AND COALESCE(is_suspended, FALSE) = TRUE),
    'pending_approval_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE id <> '__central__' AND COALESCE(cloud_sync_approved, FALSE) = FALSE),
    'pending_submissions', (SELECT COUNT(*)::INTEGER FROM public.school_pending_submissions WHERE status = 'pending'),
    'total_students', (SELECT COUNT(*)::INTEGER FROM public.students WHERE deleted_at IS NULL),
    'total_photos', (SELECT COUNT(*)::INTEGER FROM public.students WHERE deleted_at IS NULL AND photo_url IS NOT NULL AND photo_url <> ''),
    'total_media_kb', ROUND(COALESCE((SELECT SUM(char_length(photo_url)) FROM public.students WHERE deleted_at IS NULL AND photo_url IS NOT NULL), 0)::NUMERIC * 0.75 / 1024.0, 1),
    'total_users', (SELECT COUNT(*)::INTEGER FROM public.profiles),
    'pending_users', (SELECT COUNT(*)::INTEGER FROM public.profiles WHERE approved = FALSE),
    'total_attendance', (SELECT COUNT(*)::INTEGER FROM public.attendance),
    'total_fln', (SELECT COUNT(*)::INTEGER FROM public.fln_phases),
    'total_mtr', (SELECT COUNT(*)::INTEGER FROM public.mtr_records),
    'realtime_tables', (SELECT COUNT(*)::INTEGER FROM pg_publication_tables WHERE pubname = 'supabase_realtime'),
    'database_size_mb', ROUND(pg_database_size(current_database())::NUMERIC / 1048576.0, 2)
  ) INTO v_telemetry;

  RETURN jsonb_build_object(
    'telemetry', v_telemetry,
    'schools', v_schools,
    'users', v_users,
    'audits', v_audits
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_get_cockpit_overview() TO authenticated;
GRANT USAGE ON SCHEMA app TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
