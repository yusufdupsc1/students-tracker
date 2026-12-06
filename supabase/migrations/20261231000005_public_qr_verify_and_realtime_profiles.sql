-- =============================================================================
-- v3.6.0: Public Privacy-Safe QR Certificate/Result Verification RPC
--         + Add public.profiles to supabase_realtime publication
-- =============================================================================

-- 1. Privacy-safe public credential verification (ZERO PII leaked: no phone,
--    no NID, no birth cert, no guardian details, no photo, no home address).
CREATE OR REPLACE FUNCTION public.verify_student_credential_public(
  p_student_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_id TEXT := btrim(coalesce(p_student_id, ''));
  v_row RECORD;
  v_present INTEGER := 0;
  v_total INTEGER := 0;
BEGIN
  IF v_clean_id = '' OR length(v_clean_id) > 120 THEN
    RETURN jsonb_build_object('verified', FALSE, 'reason', 'invalid_code');
  END IF;

  SELECT
    st.id,
    st.school_id,
    st.class_id,
    st.roll,
    st.name,
    st.attendance,
    coalesce(sc.name, 'সরকারি প্রাথমিক বিদ্যালয়') AS school_name,
    coalesce(sc.upazila, '') AS school_upazila,
    coalesce(sc.district, '') AS school_district,
    st.updated_at
  INTO v_row
  FROM public.students st
  LEFT JOIN public.schools sc ON sc.id = st.school_id
  WHERE st.id = v_clean_id
    AND st.deleted_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('verified', FALSE, 'reason', 'not_found');
  END IF;

  SELECT
    count(*) FILTER (WHERE a.status = 'present')::INTEGER,
    count(*)::INTEGER
  INTO v_present, v_total
  FROM public.attendance a
  WHERE a.school_id = v_row.school_id
    AND a.student_id = v_row.id;

  RETURN jsonb_build_object(
    'verified', TRUE,
    'student_id', v_row.id,
    'student_name', v_row.name,
    'class_id', v_row.class_id,
    'roll', v_row.roll,
    'school_name', v_row.school_name,
    'school_upazila', v_row.school_upazila,
    'school_district', v_row.school_district,
    'attendance_percent', v_row.attendance,
    'attendance_present_days', v_present,
    'attendance_total_days', v_total,
    'verified_at', now(),
    'record_updated_at', v_row.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_student_credential_public(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_student_credential_public(TEXT) TO anon, authenticated;

-- 2. Enable live Realtime streaming for public.profiles so school admins see
--    new teacher signups and Central Admin approvals instantly.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'profiles'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    END IF;
  END IF;
END;
$$;
