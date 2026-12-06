-- Sprint 3 (v2.33): Cloud Sync Parity for student photos, special-needs flag,
-- and official school head-teacher signature / school seal assets.
-- Additive migration: safe on live deployments, zero downtime, zero data loss.

BEGIN;

-- 1. Add media & special-needs columns to public.students
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS special_needs BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_photo_url_max_length'
      AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_photo_url_max_length
      CHECK (photo_url IS NULL OR char_length(photo_url) <= 200000);
  END IF;
END
$$;

-- 2. Add official seal & head-teacher signature columns to public.schools
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS head_teacher_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS school_seal_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'schools_head_teacher_signature_url_max_length'
      AND conrelid = 'public.schools'::regclass
  ) THEN
    ALTER TABLE public.schools
      ADD CONSTRAINT schools_head_teacher_signature_url_max_length
      CHECK (
        head_teacher_signature_url IS NULL
        OR char_length(head_teacher_signature_url) <= 200000
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'schools_school_seal_url_max_length'
      AND conrelid = 'public.schools'::regclass
  ) THEN
    ALTER TABLE public.schools
      ADD CONSTRAINT schools_school_seal_url_max_length
      CHECK (
        school_seal_url IS NULL
        OR char_length(school_seal_url) <= 200000
      );
  END IF;
END
$$;

-- 3. Update public.apply_sync_mutation to persist the 4 new fields on push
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
            attendance = COALESCE(NULLIF(p_payload->>'attendance', '')::NUMERIC, public.students.attendance),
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

COMMIT;
