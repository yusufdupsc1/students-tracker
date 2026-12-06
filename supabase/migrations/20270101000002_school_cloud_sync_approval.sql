-- School-Level Cloud Sync Approval Governance (v3.9.0)
-- 1. Adds `cloud_sync_approved BOOLEAN NOT NULL DEFAULT FALSE` to `public.schools`.
--    Existing schools are backfilled to TRUE so active schools continue seamlessly;
--    every new school (whether created or self-registered) starts FALSE until
--    Central Admin approves it from Master Admin Cockpit.
-- 2. Enforces via trigger that ONLY Central System Admin (or service_role/migration)
--    can flip `cloud_sync_approved` to TRUE.
-- 3. Once Central Admin approves a school (`cloud_sync_approved = TRUE`), its
--    approved School Admin (`role = 'admin'`, `approved = TRUE`) can freely sync
--    all school data & teachers to Supabase Cloud without per-action approval.
-- 4. Central System Admin retains full unrestricted control across all schools.

BEGIN;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS cloud_sync_approved BOOLEAN NOT NULL DEFAULT FALSE;

-- Backfill currently existing schools to approved so active production schools are unaffected
UPDATE public.schools
SET cloud_sync_approved = TRUE
WHERE id <> '__central__'
  AND COALESCE(is_suspended, FALSE) = FALSE
  AND cloud_sync_approved = FALSE;

-- Helper: checks whether a school is approved for cloud sync and not suspended
CREATE OR REPLACE FUNCTION app.is_school_sync_approved(target_school_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.schools s
    WHERE s.id = target_school_id
      AND COALESCE(s.is_suspended, FALSE) = FALSE
      AND COALESCE(s.cloud_sync_approved, FALSE) = TRUE
  );
$$;

REVOKE ALL ON FUNCTION app.is_school_sync_approved(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.is_school_sync_approved(TEXT) TO authenticated, service_role;

-- Trigger: prevent non-Central-Admin users from self-approving a school's cloud sync
CREATE OR REPLACE FUNCTION app.enforce_school_sync_approval_governance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
BEGIN
  IF auth.uid() IS NULL OR app.is_master_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.cloud_sync_approved := FALSE;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.cloud_sync_approved IS DISTINCT FROM OLD.cloud_sync_approved THEN
      RAISE EXCEPTION 'Only Central System Admin may change school cloud sync approval'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_school_sync_approval ON public.schools;
CREATE TRIGGER trg_enforce_school_sync_approval
  BEFORE INSERT OR UPDATE ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION app.enforce_school_sync_approval_governance();

-- Upgrade apply_sync_mutation to enforce school-level cloud sync approval
CREATE OR REPLACE FUNCTION public.apply_sync_mutation(
  p_op_id UUID,
  p_school_id TEXT,
  p_entity TEXT,
  p_entity_id TEXT,
  p_class_id INTEGER DEFAULT NULL,
  p_operation TEXT DEFAULT 'upsert',
  p_base_version INTEGER DEFAULT NULL,
  p_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, app, auth
AS $$
DECLARE
  v_gate RECORD;
  v_existing JSONB;
  v_existing_ver INTEGER;
  v_effective_class_id INTEGER;
  v_payload_hash TEXT;
  v_result JSONB;
BEGIN
  IF NOT app.is_approved_member(p_school_id) THEN
    RAISE EXCEPTION 'Unauthorized school scope %', p_school_id
      USING ERRCODE = '42501';
  END IF;

  IF NOT app.is_master_admin() AND NOT app.is_school_sync_approved(p_school_id) THEN
    RAISE EXCEPTION 'SCHOOL_SYNC_NOT_APPROVED: বিদ্যালয়ের ক্লাউড সিঙ্ক এখনো সেন্ট্রাল অ্যাডমিন কর্তৃক অনুমোদিত হয়নি'
      USING ERRCODE = '42501', DETAIL = 'SCHOOL_SYNC_NOT_APPROVED';
  END IF;

  IF p_entity IN ('student', 'marks', 'attendance', 'fln', 'mtr') THEN
    v_effective_class_id := COALESCE(p_class_id, NULLIF(p_payload->>'classId', '')::INTEGER);
    IF v_effective_class_id IS NOT NULL AND NOT app.has_class_access(p_school_id, v_effective_class_id) THEN
      RAISE EXCEPTION 'Forbidden class scope % for school %', v_effective_class_id, p_school_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_entity NOT IN ('student', 'marks', 'attendance', 'fln', 'mtr', 'school') THEN
    RAISE EXCEPTION 'Unsupported sync entity %', p_entity
      USING ERRCODE = '0A000', DETAIL = 'UNSUPPORTED_SYNC_ENTITY';
  END IF;

  v_payload_hash := encode(sha256(convert_to(COALESCE(p_payload::TEXT, '{}'), 'UTF8')), 'hex');

  SELECT * INTO v_gate
  FROM app.begin_idempotent_op(
    p_op_id,
    p_school_id,
    p_entity || ':' || p_operation,
    v_payload_hash,
    '{}'::JSONB
  );

  IF v_gate.already_processed THEN
    RETURN v_gate.cached_result;
  END IF;

  IF p_entity IN ('student', 'marks') THEN
    SELECT to_jsonb(s.*), s.version INTO v_existing, v_existing_ver
    FROM public.students s
    WHERE s.school_id = p_school_id AND s.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on student % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

    IF p_operation = 'delete' THEN
      UPDATE public.students
      SET deleted_at = NOW(),
          version = COALESCE(version, 1) + 1,
          updated_at = NOW()
      WHERE school_id = p_school_id AND id = p_entity_id
      RETURNING to_jsonb(students.*) INTO v_result;
    ELSE
      INSERT INTO public.students (
        id, school_id, class_id, roll, name, attendance, marks, term_marks,
        photo_url, special_needs, version, updated_at, deleted_at
      )
      VALUES (
        p_entity_id,
        p_school_id,
        COALESCE((p_payload->>'classId')::INTEGER, p_class_id, 1),
        COALESCE((p_payload->>'roll')::INTEGER, 1),
        COALESCE(p_payload->>'name', ''),
        NULLIF(p_payload->>'attendance', '')::NUMERIC,
        COALESCE(p_payload->'marks', '{}'::JSONB),
        COALESCE(p_payload->'termMarks', '{}'::JSONB),
        NULLIF(p_payload->>'photoUrl', ''),
        COALESCE((p_payload->>'specialNeeds')::BOOLEAN, FALSE),
        COALESCE(v_existing_ver, 0) + 1,
        NOW(),
        NULL
      )
      ON CONFLICT (school_id, id) DO UPDATE
        SET class_id = COALESCE((p_payload->>'classId')::INTEGER, public.students.class_id),
            roll = COALESCE((p_payload->>'roll')::INTEGER, public.students.roll),
            name = COALESCE(NULLIF(p_payload->>'name', ''), public.students.name),
            attendance = CASE
              WHEN p_payload ? 'attendance' THEN NULLIF(p_payload->>'attendance', '')::NUMERIC
              ELSE public.students.attendance
            END,
            marks = COALESCE(p_payload->'marks', public.students.marks),
            term_marks = COALESCE(p_payload->'termMarks', public.students.term_marks),
            photo_url = CASE
              WHEN p_payload ? 'photoUrl' THEN NULLIF(p_payload->>'photoUrl', '')
              ELSE public.students.photo_url
            END,
            special_needs = CASE
              WHEN p_payload ? 'specialNeeds' THEN COALESCE((p_payload->>'specialNeeds')::BOOLEAN, FALSE)
              ELSE public.students.special_needs
            END,
            version = public.students.version + 1,
            updated_at = NOW(),
            deleted_at = NULL
      RETURNING to_jsonb(students.*) INTO v_result;
    END IF;

  ELSIF p_entity = 'attendance' THEN
    SELECT to_jsonb(a.*), a.version INTO v_existing, v_existing_ver
    FROM public.attendance a
    WHERE a.school_id = p_school_id AND a.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on attendance % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

    IF p_operation = 'delete' THEN
      DELETE FROM public.attendance
      WHERE school_id = p_school_id AND id = p_entity_id;
      v_result := jsonb_build_object(
        'id', p_entity_id,
        'deleted', TRUE,
        'version', COALESCE(v_existing_ver, p_base_version, 0) + 1
      );
    ELSE
    INSERT INTO public.attendance (
      id, school_id, student_id, class_id, date, status, version, updated_at
    )
    VALUES (
      p_entity_id,
      p_school_id,
      p_payload->>'studentId',
      COALESCE((p_payload->>'classId')::INTEGER, p_class_id),
      (p_payload->>'date')::DATE,
      p_payload->>'status',
      COALESCE(v_existing_ver, 0) + 1,
      NOW()
    )
    ON CONFLICT (school_id, student_id, date) DO UPDATE
      SET status = EXCLUDED.status,
          class_id = EXCLUDED.class_id,
          version = public.attendance.version + 1,
          updated_at = NOW()
    RETURNING to_jsonb(attendance.*) INTO v_result;
    END IF;

  ELSIF p_entity = 'fln' THEN
    SELECT to_jsonb(f.*), f.version INTO v_existing, v_existing_ver
    FROM public.fln_phases f
    WHERE f.school_id = p_school_id AND f.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on fln % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

    IF p_operation = 'delete' THEN
      DELETE FROM public.fln_phases
      WHERE school_id = p_school_id AND id = p_entity_id;
      v_result := jsonb_build_object(
        'id', p_entity_id,
        'deleted', TRUE,
        'version', COALESCE(v_existing_ver, p_base_version, 0) + 1
      );
    ELSE
    INSERT INTO public.fln_phases (
      id, school_id, student_id, class_id, roll, phase, subject, scores, version, updated_at
    )
    VALUES (
      p_entity_id,
      p_school_id,
      p_payload->>'studentId',
      COALESCE((p_payload->>'classId')::INTEGER, p_class_id),
      COALESCE((p_payload->>'roll')::INTEGER, 1),
      p_payload->>'phase',
      p_payload->>'subject',
      COALESCE(p_payload->'scores', '{}'::JSONB),
      COALESCE(v_existing_ver, 0) + 1,
      NOW()
    )
    ON CONFLICT (school_id, student_id, phase, subject) DO UPDATE
      SET scores = EXCLUDED.scores,
          version = public.fln_phases.version + 1,
          updated_at = NOW()
    RETURNING to_jsonb(fln_phases.*) INTO v_result;
    END IF;

  ELSIF p_entity = 'mtr' THEN
    SELECT to_jsonb(m.*), m.version INTO v_existing, v_existing_ver
    FROM public.mtr_records m
    WHERE m.school_id = p_school_id AND m.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on mtr % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

    IF p_operation = 'delete' THEN
      DELETE FROM public.mtr_records
      WHERE school_id = p_school_id AND id = p_entity_id;
      v_result := jsonb_build_object(
        'id', p_entity_id,
        'deleted', TRUE,
        'version', COALESCE(v_existing_ver, p_base_version, 0) + 1
      );
    ELSE
    INSERT INTO public.mtr_records (
      id, school_id, student_id, class_id, roll, bangla_reading, math_four_rules, english_reading, phase, version, updated_at
    )
    VALUES (
      p_entity_id,
      p_school_id,
      p_payload->>'studentId',
      COALESCE((p_payload->>'classId')::INTEGER, p_class_id),
      COALESCE((p_payload->>'roll')::INTEGER, 1),
      p_payload->>'banglaReading',
      p_payload->>'mathFourRules',
      p_payload->>'englishReading',
      COALESCE(p_payload->>'phase', 'baseline'),
      COALESCE(v_existing_ver, 0) + 1,
      NOW()
    )
    ON CONFLICT (school_id, student_id, phase) DO UPDATE
      SET bangla_reading = EXCLUDED.bangla_reading,
          math_four_rules = EXCLUDED.math_four_rules,
          english_reading = EXCLUDED.english_reading,
          version = public.mtr_records.version + 1,
          updated_at = NOW()
    RETURNING to_jsonb(mtr_records.*) INTO v_result;
    END IF;

  ELSIF p_entity = 'school' THEN
    SELECT to_jsonb(sc.*), sc.version INTO v_existing, v_existing_ver
    FROM public.schools sc
    WHERE sc.id = p_school_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on school % (expected %, actual %)', p_school_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

    UPDATE public.schools
    SET name = COALESCE(NULLIF(p_payload->>'name', ''), name),
        village = COALESCE(p_payload->>'village', village),
        post_office = COALESCE(p_payload->>'postOffice', post_office),
        upazila = COALESCE(p_payload->>'upazila', upazila),
        district = COALESCE(p_payload->>'district', district),
        term_weights = COALESCE(p_payload->'termWeights', term_weights),
        at_risk_cutoff = COALESCE((p_payload->>'atRiskCutoff')::NUMERIC, at_risk_cutoff),
        on_track_cutoff = COALESCE((p_payload->>'onTrackCutoff')::NUMERIC, on_track_cutoff),
        head_teacher_signature_url = CASE
          WHEN p_payload ? 'headTeacherSignatureUrl' THEN NULLIF(p_payload->>'headTeacherSignatureUrl', '')
          ELSE head_teacher_signature_url
        END,
        school_seal_url = CASE
          WHEN p_payload ? 'schoolSealUrl' THEN NULLIF(p_payload->>'schoolSealUrl', '')
          ELSE school_seal_url
        END,
        version = version + 1,
        updated_at = NOW()
    WHERE id = p_school_id
    RETURNING to_jsonb(schools.*) INTO v_result;
  END IF;

  v_result := jsonb_build_object(
    'applied', TRUE,
    'serverVersion', COALESCE((v_result->>'version')::INTEGER, 1),
    'serverRecord', COALESCE(v_result, '{}'::JSONB)
  );

  UPDATE public.processed_ops
  SET result = v_result
  WHERE op_id = p_op_id AND school_id = p_school_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_sync_mutation(UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_sync_mutation(UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER, JSONB) TO authenticated;

-- Central Admin RPC: approve or suspend a school's cloud sync (1-tap from Cockpit)
CREATE OR REPLACE FUNCTION public.master_set_school_sync_approval(
  p_school_id TEXT,
  p_approved BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_row JSONB;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_school_id IS NULL OR BTRIM(p_school_id) = '' OR p_school_id = '__central__' THEN
    RAISE EXCEPTION 'Invalid school_id' USING ERRCODE = '22023';
  END IF;

  UPDATE public.schools
  SET
    cloud_sync_approved = COALESCE(p_approved, FALSE),
    updated_at = NOW(),
    version = version + 1
  WHERE id = p_school_id
  RETURNING to_jsonb(schools.*) INTO v_row;

  IF v_row IS NULL THEN
    RAISE EXCEPTION 'School % not found', p_school_id USING ERRCODE = 'P0002';
  END IF;

  -- When Central Admin approves a school, also approve any pending school admin waiting for onboarding
  IF COALESCE(p_approved, FALSE) = TRUE THEN
    UPDATE public.profiles
    SET
      approved = TRUE,
      updated_at = NOW(),
      version = version + 1
    WHERE school_id = p_school_id
      AND role = 'admin'::app.app_role
      AND approved = FALSE;
  END IF;

  INSERT INTO public.audit_logs (school_id, actor_id, action, resource_type, resource_id, after_state)
  VALUES (
    p_school_id,
    auth.uid(),
    CASE WHEN COALESCE(p_approved, FALSE) THEN 'school_sync_approved' ELSE 'school_sync_revoked' END,
    'school',
    p_school_id,
    jsonb_build_object('cloud_sync_approved', COALESCE(p_approved, FALSE))
  );

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.master_set_school_sync_approval(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.master_set_school_sync_approval(TEXT, BOOLEAN) TO authenticated;

-- Upgrade master_get_cockpit_overview() to expose cloud_sync_approved & pending_approval_schools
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
      (SELECT COUNT(*)::INTEGER FROM public.mtr_records mt WHERE mt.school_id = s.id) AS mtr_count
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

-- Keep service_role permissions intact for Edge Functions
GRANT USAGE ON SCHEMA app TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
