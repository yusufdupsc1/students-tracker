-- Cloud-synced granular privileges + full Central Admin & School Admin user control.
-- 1. Adds `custom_privileges TEXT[]` to `public.profiles` so the 10 granular RBAC
--    permissions sync across devices and are editable by both School Admins (scoped
--    to their own school_id) and Central System Admin (all schools).
-- 2. Upgrades `master_get_cockpit_overview()` to expose `custom_privileges` per user.
-- 3. Upgrades `master_manage_user()` so Central Admin can update full_name, role,
--    school_id, approved, assigned_class_ids, and custom_privileges in one call.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS custom_privileges TEXT[] DEFAULT NULL;

-- Ensure updated_at stays accurate and custom_privileges only accepts known keys
-- (validated gracefully at application/Edge Function level while allowing NULL for role defaults).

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

DROP FUNCTION IF EXISTS public.master_manage_user(UUID, TEXT, TEXT, BOOLEAN, INTEGER[]);

CREATE OR REPLACE FUNCTION public.master_manage_user(
  p_user_id UUID,
  p_school_id TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_approved BOOLEAN DEFAULT NULL,
  p_assigned_class_ids INTEGER[] DEFAULT NULL,
  p_full_name TEXT DEFAULT NULL,
  p_custom_privileges TEXT[] DEFAULT NULL,
  p_clear_custom_privileges BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_existing public.profiles%ROWTYPE;
  v_row JSONB;
  v_next_school TEXT;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
  END IF;

  IF LOWER(v_existing.email) = 'yusufdupsc1@gmail.com' THEN
    IF (p_role IS NOT NULL AND p_role <> 'admin')
       OR (p_approved IS NOT NULL AND p_approved = FALSE)
       OR (p_school_id IS NOT NULL AND p_school_id <> '__central__') THEN
      RAISE EXCEPTION 'Master Admin account cannot be demoted, suspended, or reassigned' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_next_school := COALESCE(NULLIF(TRIM(p_school_id), ''), v_existing.school_id);

  UPDATE public.profiles
  SET
    school_id = v_next_school,
    role = COALESCE(p_role::app.app_role, role),
    approved = COALESCE(p_approved, approved),
    assigned_class_ids = COALESCE(p_assigned_class_ids, assigned_class_ids),
    full_name = COALESCE(NULLIF(TRIM(p_full_name), ''), full_name),
    custom_privileges = CASE
      WHEN COALESCE(p_clear_custom_privileges, FALSE) THEN NULL
      WHEN p_custom_privileges IS NOT NULL THEN p_custom_privileges
      ELSE custom_privileges
    END,
    updated_at = NOW(),
    version = version + 1
  WHERE id = p_user_id
  RETURNING to_jsonb(profiles.*) INTO v_row;

  INSERT INTO public.audit_logs (school_id, actor_id, action, resource_type, resource_id, after_snapshot)
  VALUES (
    v_next_school,
    auth.uid(),
    'manage',
    'users',
    p_user_id::TEXT,
    v_row
  );

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_get_cockpit_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_manage_user(UUID, TEXT, TEXT, BOOLEAN, INTEGER[], TEXT, TEXT[], BOOLEAN) TO authenticated;

-- Ensure service_role (used by admin-user-sync Edge Function) can access app schema types/triggers and public tables
GRANT USAGE ON SCHEMA app TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
