-- Production Real-Time Hygiene & Server-Side Attendance Sync Trigger
-- Guarantees public.students.attendance can NEVER go stale across devices,
-- purges expired idempotency logs, and verifies Realtime publication.

BEGIN;

-- 1. Automatic DB-level trigger to keep public.students.attendance in sync with public.attendance
CREATE OR REPLACE FUNCTION public.recompute_student_attendance_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id TEXT;
  v_student_id TEXT;
  v_total INTEGER;
  v_present INTEGER;
  v_next_pct NUMERIC;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_school_id := OLD.school_id;
    v_student_id := OLD.student_id;
  ELSE
    v_school_id := NEW.school_id;
    v_student_id := NEW.student_id;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COUNT(*) FILTER (WHERE status = 'present')::INTEGER
  INTO v_total, v_present
  FROM public.attendance
  WHERE school_id = v_school_id
    AND student_id = v_student_id;

  IF v_total > 0 THEN
    v_next_pct := ROUND((v_present::NUMERIC / v_total::NUMERIC) * 100, 1);
  ELSE
    v_next_pct := NULL;
  END IF;

  UPDATE public.students
  SET attendance = v_next_pct,
      version = version + 1,
      updated_at = NOW()
  WHERE school_id = v_school_id
    AND id = v_student_id
    AND attendance IS DISTINCT FROM v_next_pct;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_sync_student_pct ON public.attendance;
CREATE TRIGGER trg_attendance_sync_student_pct
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.recompute_student_attendance_trigger();

-- 2. Reconcile all existing students against actual attendance rows right now
--    (clears any stale cached 100% when 0 attendance rows exist)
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
)
UPDATE public.students s
SET attendance = agg.live_pct,
    version = s.version + 1,
    updated_at = NOW()
FROM (
  SELECT
    st.school_id,
    st.id AS student_id,
    a.live_pct
  FROM public.students st
  LEFT JOIN agg a
    ON a.school_id = st.school_id AND a.student_id = st.id
) agg
WHERE s.school_id = agg.school_id
  AND s.id = agg.student_id
  AND s.attendance IS DISTINCT FROM agg.live_pct;

-- 3. Purge expired idempotency ledger rows so database stays lean
DELETE FROM public.processed_ops
WHERE expires_at < NOW();

-- 4. Ensure Realtime REPLICA IDENTITY FULL & publication on all 5 core tables
ALTER TABLE public.schools REPLICA IDENTITY FULL;
ALTER TABLE public.students REPLICA IDENTITY FULL;
ALTER TABLE public.attendance REPLICA IDENTITY FULL;
ALTER TABLE public.fln_phases REPLICA IDENTITY FULL;
ALTER TABLE public.mtr_records REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'public.schools',
    'public.students',
    'public.attendance',
    'public.fln_phases',
    'public.mtr_records'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = split_part(tbl, '.', 1)
          AND tablename = split_part(tbl, '.', 2)
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %s', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
