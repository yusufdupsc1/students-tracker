-- ============================================================================
-- v3.4.0: Hard 30KB Media Constraints, Public School Directory RPC, &
--         Per-School Media Storage Telemetry for Central Admin
-- ============================================================================

-- 1. Tighten server-side photo & school media length constraints
--    45,000 Base64 chars ≈ 33 KB binary (gives tiny Base64 header headroom above 30 KB)
--    60,000 Base64 chars ≈ 44 KB binary for transparent PNG school logos/seals/signatures
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'students_photo_url_max_length'
  ) THEN
    ALTER TABLE public.students DROP CONSTRAINT students_photo_url_max_length;
  END IF;
  ALTER TABLE public.students
    ADD CONSTRAINT students_photo_url_max_length
    CHECK (photo_url IS NULL OR char_length(photo_url) <= 45000) NOT VALID;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'schools_head_teacher_signature_url_max_length'
  ) THEN
    ALTER TABLE public.schools DROP CONSTRAINT schools_head_teacher_signature_url_max_length;
  END IF;
  ALTER TABLE public.schools
    ADD CONSTRAINT schools_head_teacher_signature_url_max_length
    CHECK (
      head_teacher_signature_url IS NULL
      OR char_length(head_teacher_signature_url) <= 60000
    ) NOT VALID;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'schools_school_seal_url_max_length'
  ) THEN
    ALTER TABLE public.schools DROP CONSTRAINT schools_school_seal_url_max_length;
  END IF;
  ALTER TABLE public.schools
    ADD CONSTRAINT schools_school_seal_url_max_length
    CHECK (
      school_seal_url IS NULL
      OR char_length(school_seal_url) <= 60000
    ) NOT VALID;
END
$$;

-- 2. Public non-PII active school directory RPC for Signup searchable selector
CREATE OR REPLACE FUNCTION public.list_active_schools_public()
RETURNS TABLE (
  id TEXT,
  name TEXT,
  upazila TEXT,
  district TEXT
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT
    s.id,
    s.name,
    COALESCE(s.upazila, '') AS upazila,
    COALESCE(s.district, '') AS district
  FROM public.schools s
  WHERE COALESCE(s.is_suspended, FALSE) = FALSE
    AND s.id <> '__central__'
  ORDER BY (s.id <> 'school'), s.name ASC
  LIMIT 200;
$$;

GRANT EXECUTE ON FUNCTION public.list_active_schools_public() TO anon, authenticated;

-- 3. Extend master_get_cockpit_overview() with per-school photo_count & media_kb telemetry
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

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY (t.id <> 'school'), t.updated_at DESC), '[]'::JSONB)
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
      s.version,
      s.updated_at,
      (SELECT COUNT(*)::INTEGER FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL) AS student_count,
      (SELECT COUNT(*)::INTEGER FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL AND st.photo_url IS NOT NULL AND st.photo_url <> '') AS photo_count,
      ROUND((
        COALESCE((SELECT SUM(char_length(st.photo_url)) FROM public.students st WHERE st.school_id = s.id AND st.deleted_at IS NULL AND st.photo_url IS NOT NULL), 0)
        + COALESCE(char_length(s.logo_url), 0)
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
