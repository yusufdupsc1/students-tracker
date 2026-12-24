-- Board-approved hardening migration (2026-12-24):
-- 1. Fix Bangladesh timezone (Asia/Dhaka, UTC+6) trap on public.attendance date CHECK constraint
--    (previous UTC CURRENT_DATE rejected 00:00–05:59 BST local-date attendance with 23514).
-- 2. Enforce least-privilege EXECUTE grants on app.* helper/RPC functions (revoke from PUBLIC & anon).
-- 3. Harden public.apply_sync_mutation:
--    - Enforce app.has_class_access using COALESCE(p_class_id, (p_payload->>'classId')::INTEGER)
--    - Persist students.attendance column on upsert (was silently dropped)
--    - Check p_base_version optimistic concurrency on school updates
--    - Use SHA-256 instead of md5 for idempotency payload hashing

BEGIN;

-- 1. Bangladesh timezone-safe attendance date constraint
ALTER TABLE public.attendance
  DROP CONSTRAINT IF EXISTS attendance_date_check;

ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_date_check
  CHECK (date <= (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE);

-- 2. Explicit least-privilege EXECUTE grants on app.* helper/RPC functions
REVOKE ALL ON FUNCTION app.current_school_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.current_school_id() TO authenticated;

REVOKE ALL ON FUNCTION app.current_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.current_role() TO authenticated;

REVOKE ALL ON FUNCTION app.is_approved_member(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.is_approved_member(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION app.has_class_access(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.has_class_access(TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION app.begin_idempotent_op(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION app.begin_idempotent_op(UUID, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- 3. Hardened public.apply_sync_mutation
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
        id, school_id, class_id, roll, name, attendance, marks, term_marks, version, updated_at, deleted_at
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
        COALESCE(v_existing_ver, 0) + 1,
        NOW(),
        NULL
      )
      ON CONFLICT (school_id, id) DO UPDATE
        SET class_id = COALESCE((p_payload->>'classId')::INTEGER, public.students.class_id),
            roll = COALESCE((p_payload->>'roll')::INTEGER, public.students.roll),
            name = COALESCE(NULLIF(p_payload->>'name', ''), public.students.name),
            attendance = COALESCE(NULLIF(p_payload->>'attendance', '')::NUMERIC, public.students.attendance),
            marks = COALESCE(p_payload->'marks', public.students.marks),
            term_marks = COALESCE(p_payload->'termMarks', public.students.term_marks),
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

  ELSIF p_entity = 'fln' THEN
    SELECT to_jsonb(f.*), f.version INTO v_existing, v_existing_ver
    FROM public.fln_phases f
    WHERE f.school_id = p_school_id AND f.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on fln % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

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

  ELSIF p_entity = 'mtr' THEN
    SELECT to_jsonb(m.*), m.version INTO v_existing, v_existing_ver
    FROM public.mtr_records m
    WHERE m.school_id = p_school_id AND m.id = p_entity_id;

    IF p_base_version IS NOT NULL AND v_existing_ver IS NOT NULL AND v_existing_ver <> p_base_version THEN
      RAISE EXCEPTION 'VERSION_CONFLICT on mtr % (expected %, actual %)', p_entity_id, p_base_version, v_existing_ver
        USING ERRCODE = '23505', DETAIL = 'VERSION_CONFLICT';
    END IF;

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

COMMIT;
