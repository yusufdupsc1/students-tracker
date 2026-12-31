-- Central Admin Isolation, Identity Separation & School Contact Email (v3.2.2)
-- Fixes:
-- 1. Decouples Central System Admin (yusufdupsc1@gmail.com -> ইউসুফ আলী) from individual school
--    data by assigning school_id = '__central__', preventing school-scoped RLS/sync mutations.
-- 2. Promotes gpsbezkhonda@gmail.com (শাপলা পারভীন) to approved School Admin of
--    বেজখন্ড সঃ প্রাঃ বিদ্যালয় (school_id = 'school') and records contact_email on public.schools.
-- 3. Exposes contact_email in master_get_cockpit_overview(), master_create_school(), and
--    master_update_school().

BEGIN;

-- 1. Add contact_email column on public.schools and set বেজখন্ড সঃ প্রাঃ বিদ্যালয় email
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS contact_email TEXT NOT NULL DEFAULT '';

UPDATE public.schools
SET
  contact_email = 'gpsbezkhonda@gmail.com',
  updated_at = NOW()
WHERE id = 'school';

-- 2. Decouple Central Admin (yusufdupsc1@gmail.com) as ইউসুফ আলী under '__central__' scope
UPDATE public.profiles
SET
  school_id = '__central__',
  full_name = 'ইউসুফ আলী',
  role = 'admin'::app.app_role,
  approved = TRUE,
  assigned_class_ids = ARRAY[1, 2, 3, 4, 5],
  updated_at = NOW()
WHERE LOWER(email) = 'yusufdupsc1@gmail.com';

UPDATE auth.users
SET
  raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::JSONB)
    || jsonb_build_object(
      'full_name', 'ইউসুফ আলী',
      'name', 'ইউসুফ আলী',
      'school_id', '__central__'
    ),
  updated_at = NOW()
WHERE LOWER(email) = 'yusufdupsc1@gmail.com';

-- 3. Assign gpsbezkhonda@gmail.com as approved School Admin (শাপলা পারভীন) for school='school'
UPDATE public.profiles
SET
  school_id = 'school',
  full_name = 'শাপলা পারভীন',
  role = 'admin'::app.app_role,
  approved = TRUE,
  assigned_class_ids = ARRAY[1, 2, 3, 4, 5],
  updated_at = NOW()
WHERE LOWER(email) = 'gpsbezkhonda@gmail.com';

UPDATE auth.users
SET
  raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::JSONB)
    || jsonb_build_object(
      'full_name', 'শাপলা পারভীন',
      'name', 'শাপলা পারভীন',
      'school_id', 'school'
    ),
  updated_at = NOW()
WHERE LOWER(email) = 'gpsbezkhonda@gmail.com';

-- 4. Update auth signup trigger so Central Admin always stays isolated in '__central__'
CREATE OR REPLACE FUNCTION app.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_requested_school_id TEXT;
  v_school_id TEXT := 'school';
  v_school_mode TEXT;
  v_school_name TEXT;
  v_upazila TEXT;
  v_district TEXT;
  v_email TEXT;
  v_full_name TEXT;
  v_has_admin BOOLEAN;
  v_is_primary_admin BOOLEAN;
BEGIN
  v_email := LOWER(COALESCE(NEW.email, NEW.id::TEXT || '@local.invalid'));
  v_is_primary_admin := (v_email = 'yusufdupsc1@gmail.com');

  IF v_is_primary_admin THEN
    v_school_id := '__central__';
  ELSE
    v_requested_school_id := NULLIF(
      BTRIM(COALESCE(NEW.raw_user_meta_data->>'school_id', '')),
      ''
    );
    v_school_mode := LOWER(COALESCE(NEW.raw_user_meta_data->>'school_mode', 'join'));
    v_school_name := NULLIF(
      BTRIM(COALESCE(NEW.raw_user_meta_data->>'school_name', '')),
      ''
    );
    v_upazila := COALESCE(BTRIM(COALESCE(NEW.raw_user_meta_data->>'upazila', '')), '');
    v_district := COALESCE(BTRIM(COALESCE(NEW.raw_user_meta_data->>'district', '')), '');

    IF v_requested_school_id IS NOT NULL AND v_requested_school_id ~ '^[a-z0-9_-]{3,40}$' THEN
      v_school_id := v_requested_school_id;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('bootstrap_profiles_' || v_school_id));

    IF v_school_mode = 'create' OR NOT EXISTS (SELECT 1 FROM public.schools WHERE id = v_school_id) THEN
      INSERT INTO public.schools (
        id, name, contact_email, village, post_office, upazila, district, academic_year, version, updated_at
      )
      VALUES (
        v_school_id,
        COALESCE(v_school_name, 'সরকারি প্রাথমিক বিদ্যালয়'),
        v_email,
        '',
        '',
        v_upazila,
        v_district,
        EXTRACT(YEAR FROM NOW())::INTEGER,
        1,
        NOW()
      )
      ON CONFLICT (id) DO NOTHING;

      PERFORM app.seed_school_defaults(v_school_id);
    END IF;
  END IF;

  v_full_name := NULLIF(
    BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', '')),
    ''
  );
  IF v_full_name IS NULL THEN
    v_full_name := CASE
      WHEN v_is_primary_admin THEN 'ইউসুফ আলী'
      ELSE SPLIT_PART(v_email, '@', 1)
    END;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE school_id = v_school_id
      AND role = 'admin'
      AND approved = TRUE
  ) INTO v_has_admin;

  INSERT INTO public.profiles (
    id,
    school_id,
    email,
    full_name,
    role,
    approved,
    assigned_class_ids
  )
  VALUES (
    NEW.id,
    v_school_id,
    v_email,
    v_full_name,
    CASE WHEN v_is_primary_admin OR NOT v_has_admin THEN 'admin'::app.app_role ELSE 'teacher'::app.app_role END,
    (v_is_primary_admin OR NOT v_has_admin),
    CASE WHEN v_is_primary_admin OR NOT v_has_admin THEN ARRAY[1, 2, 3, 4, 5] ELSE '{}'::INTEGER[] END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 5. Update master_get_cockpit_overview() to expose school contact_email & clean Central Admin label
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
      (SELECT COUNT(*)::INTEGER FROM public.profiles pr WHERE pr.school_id = s.id) AS user_count,
      (SELECT COUNT(*)::INTEGER FROM public.attendance at WHERE at.school_id = s.id) AS attendance_count,
      (SELECT COUNT(*)::INTEGER FROM public.fln_phases fl WHERE fl.school_id = s.id) AS fln_count,
      (SELECT COUNT(*)::INTEGER FROM public.mtr_records mt WHERE mt.school_id = s.id) AS mtr_count
    FROM public.schools s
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
    'total_schools', (SELECT COUNT(*)::INTEGER FROM public.schools),
    'active_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE COALESCE(is_suspended, FALSE) = FALSE),
    'suspended_schools', (SELECT COUNT(*)::INTEGER FROM public.schools WHERE COALESCE(is_suspended, FALSE) = TRUE),
    'total_students', (SELECT COUNT(*)::INTEGER FROM public.students WHERE deleted_at IS NULL),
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

-- 6. Update master_create_school() & master_update_school() to support contact_email
DROP FUNCTION IF EXISTS public.master_create_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.master_create_school(
  p_school_id TEXT,
  p_name TEXT,
  p_emis TEXT DEFAULT '',
  p_village TEXT DEFAULT '',
  p_upazila TEXT DEFAULT '',
  p_district TEXT DEFAULT '',
  p_academic_year INTEGER DEFAULT 2027,
  p_contact_email TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_id TEXT;
  v_row JSONB;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  v_id := LOWER(BTRIM(COALESCE(p_school_id, '')));
  IF v_id = '' OR v_id !~ '^[a-z0-9_-]{3,40}$' THEN
    RAISE EXCEPTION 'Invalid school_id format (use 3-40 lowercase letters, digits, hyphens)' USING ERRCODE = '22023';
  END IF;
  IF BTRIM(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'School name is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.schools (
    id, name, emis, contact_email, village, post_office, upazila, district, academic_year, is_suspended, version, updated_at
  )
  VALUES (
    v_id,
    BTRIM(p_name),
    COALESCE(BTRIM(p_emis), ''),
    LOWER(COALESCE(BTRIM(p_contact_email), '')),
    COALESCE(BTRIM(p_village), ''),
    '',
    COALESCE(BTRIM(p_upazila), ''),
    COALESCE(BTRIM(p_district), ''),
    COALESCE(p_academic_year, 2027),
    FALSE,
    1,
    NOW()
  )
  RETURNING to_jsonb(schools.*) INTO v_row;

  PERFORM app.seed_school_defaults(v_id);
  RETURN v_row;
END;
$$;

DROP FUNCTION IF EXISTS public.master_update_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN);

CREATE OR REPLACE FUNCTION public.master_update_school(
  p_school_id TEXT,
  p_name TEXT DEFAULT NULL,
  p_emis TEXT DEFAULT NULL,
  p_village TEXT DEFAULT NULL,
  p_upazila TEXT DEFAULT NULL,
  p_district TEXT DEFAULT NULL,
  p_academic_year INTEGER DEFAULT NULL,
  p_is_suspended BOOLEAN DEFAULT NULL,
  p_contact_email TEXT DEFAULT NULL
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

  IF p_school_id = 'school' AND COALESCE(p_is_suspended, FALSE) = TRUE THEN
    RAISE EXCEPTION 'Primary master school cannot be suspended' USING ERRCODE = '42501';
  END IF;

  UPDATE public.schools
  SET
    name = COALESCE(NULLIF(BTRIM(p_name), ''), name),
    emis = COALESCE(p_emis, emis),
    contact_email = COALESCE(LOWER(BTRIM(p_contact_email)), contact_email),
    village = COALESCE(p_village, village),
    upazila = COALESCE(p_upazila, upazila),
    district = COALESCE(p_district, district),
    academic_year = COALESCE(p_academic_year, academic_year),
    is_suspended = COALESCE(p_is_suspended, is_suspended),
    version = version + 1,
    updated_at = NOW()
  WHERE id = p_school_id
  RETURNING to_jsonb(schools.*) INTO v_row;

  IF v_row IS NULL THEN
    RAISE EXCEPTION 'School not found: %', p_school_id USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_get_cockpit_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_create_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_update_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT) TO authenticated;

COMMIT;
