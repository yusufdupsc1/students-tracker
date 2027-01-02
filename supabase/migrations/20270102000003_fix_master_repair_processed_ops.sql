-- Fix public.master_repair_database(): replace non-existent public.sync_applied_ops
-- with the actual idempotency table public.processed_ops (guarded by to_regclass).
BEGIN;

CREATE OR REPLACE FUNCTION public.master_repair_database()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_attendance_fixed INTEGER := 0;
  v_ops_purged INTEGER := 0;
  v_schools_seeded INTEGER := 0;
  v_rec RECORD;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  FOR v_rec IN
    SELECT DISTINCT p.school_id
    FROM public.profiles p
    WHERE p.school_id IS NOT NULL
      AND p.school_id <> ''
      AND p.school_id <> '__central__'
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.schools WHERE id = v_rec.school_id) THEN
      INSERT INTO public.schools (id, name, academic_year, version, updated_at)
      VALUES (v_rec.school_id, 'নতুন সরকারি প্রাথমিক বিদ্যালয়', EXTRACT(YEAR FROM NOW())::INTEGER, 1, NOW())
      ON CONFLICT (id) DO NOTHING;
      v_schools_seeded := v_schools_seeded + 1;
    END IF;
    PERFORM app.seed_school_defaults(v_rec.school_id);
  END LOOP;

  WITH agg AS (
    SELECT
      school_id,
      student_id,
      ROUND(
        (COUNT(*) FILTER (WHERE status = 'present')::NUMERIC / NULLIF(COUNT(*)::NUMERIC, 0)) * 100,
        1
      ) AS live_pct
    FROM public.attendance
    GROUP BY school_id, student_id
  ),
  updated_students AS (
    UPDATE public.students s
    SET attendance = a.live_pct,
        updated_at = NOW()
    FROM agg a
    WHERE s.school_id = a.school_id
      AND s.id = a.student_id
      AND s.deleted_at IS NULL
      AND s.attendance IS DISTINCT FROM a.live_pct
    RETURNING s.id
  )
  SELECT COUNT(*)::INTEGER INTO v_attendance_fixed FROM updated_students;

  WITH cleared_students AS (
    UPDATE public.students s
    SET attendance = NULL,
        updated_at = NOW()
    WHERE s.deleted_at IS NULL
      AND s.attendance IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.attendance a
        WHERE a.school_id = s.school_id AND a.student_id = s.id
      )
    RETURNING s.id
  )
  SELECT v_attendance_fixed + COUNT(*)::INTEGER INTO v_attendance_fixed FROM cleared_students;

  IF to_regclass('public.processed_ops') IS NOT NULL THEN
    WITH deleted_ops AS (
      DELETE FROM public.processed_ops
      WHERE expires_at < NOW()
      RETURNING op_id
    )
    SELECT COUNT(*)::INTEGER INTO v_ops_purged FROM deleted_ops;
  END IF;

  RETURN jsonb_build_object(
    'attendance_reconciled', v_attendance_fixed,
    'expired_ops_purged', v_ops_purged,
    'schools_repaired', v_schools_seeded,
    'repaired_at', NOW()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_repair_database() TO authenticated;

COMMIT;
