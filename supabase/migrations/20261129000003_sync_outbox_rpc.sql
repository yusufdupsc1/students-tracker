-- Outbox Sync Server Contract: optimistic versions, soft tombstones, and
-- `public.apply_sync_mutation` RPC supporting idempotent retries + conflict checks.

BEGIN;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.grading_scale
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.fln_phases
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.mtr_records
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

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
AS $$
DECLARE
  v_gate RECORD;
  v_existing JSONB;
  v_existing_ver INTEGER;
  v_result JSONB;
BEGIN
  IF NOT app.is_approved_member(p_school_id) THEN
    RAISE EXCEPTION 'Unauthorized school scope %', p_school_id
      USING ERRCODE = '42501';
  END IF;

  IF p_entity IN ('student', 'marks', 'attendance', 'fln', 'mtr') AND p_class_id IS NOT NULL THEN
    IF NOT app.has_class_access(p_school_id, p_class_id) THEN
      RAISE EXCEPTION 'Forbidden class scope % for school %', p_class_id, p_school_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_gate
  FROM app.begin_idempotent_op(
    p_op_id,
    p_school_id,
    p_entity || ':' || p_operation,
    md5(COALESCE(p_payload::TEXT, '{}')),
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
        id, school_id, class_id, roll, name, marks, term_marks, version, updated_at, deleted_at
      )
      VALUES (
        p_entity_id,
        p_school_id,
        COALESCE((p_payload->>'classId')::INTEGER, p_class_id, 1),
        COALESCE((p_payload->>'roll')::INTEGER, 1),
        COALESCE(p_payload->>'name', ''),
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

  ELSE
    v_result := jsonb_build_object(
      'entity', p_entity,
      'entityId', p_entity_id,
      'status', 'acknowledged'
    );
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

REVOKE ALL ON FUNCTION public.apply_sync_mutation(UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_sync_mutation(UUID, TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER, JSONB) TO authenticated;

COMMIT;
