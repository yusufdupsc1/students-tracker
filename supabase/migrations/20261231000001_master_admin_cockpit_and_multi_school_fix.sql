-- Master Admin Multi-School Command Cockpit + Multi-School Signup Scope Fix
-- Fixes:
-- 1. app.handle_new_auth_user() now honors raw_user_meta_data->>'school_id' and
--    provisions public.schools + default classes + grading_scale for newly created schools
--    (eliminating "Unauthorized school scope sch-xxx" dead-letter errors).
-- 2. Adds public.schools.is_suspended for Master Admin access control.
-- 3. Adds app.is_master_admin() strictly bound to yusufdupsc1@gmail.com.
-- 4. Adds 6 SECURITY DEFINER Master Admin RPCs for Jarvis-style multi-school management.

BEGIN;

-- 1. Add is_suspended flag on public.schools for Master Admin access control
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS emis TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS academic_year INTEGER NOT NULL DEFAULT 2027,
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Master Admin identity predicate (server-enforced via verified JWT email)
CREATE OR REPLACE FUNCTION app.is_master_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
  SELECT LOWER(COALESCE(auth.jwt()->>'email', '')) = 'yusufdupsc1@gmail.com';
$$;

GRANT EXECUTE ON FUNCTION app.is_master_admin() TO authenticated;

-- 3. Helper to seed default 5 classes & NCTB grading scale for any newly created school
CREATE OR REPLACE FUNCTION app.seed_school_defaults(p_school_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app
AS $$
BEGIN
  INSERT INTO public.classes (school_id, id, name, subjects)
  VALUES
    (p_school_id, 1, 'প্রথম শ্রেণি', '[{"name":"বাংলা","fullMarks":50,"passMarks":20},{"name":"English","fullMarks":50,"passMarks":20},{"name":"গণিত","fullMarks":50,"passMarks":20}]'::JSONB),
    (p_school_id, 2, 'দ্বিতীয় শ্রেণি', '[{"name":"বাংলা","fullMarks":50,"passMarks":20},{"name":"English","fullMarks":50,"passMarks":20},{"name":"গণিত","fullMarks":50,"passMarks":20}]'::JSONB),
    (p_school_id, 3, 'তৃতীয় শ্রেণি', '[{"name":"বাংলা","fullMarks":100,"passMarks":40},{"name":"English","fullMarks":100,"passMarks":40},{"name":"গণিত","fullMarks":100,"passMarks":40},{"name":"প্রাথমিক বিজ্ঞান","fullMarks":100,"passMarks":40},{"name":"বাংলাদেশ ও বিশ্বপরিচয়","fullMarks":100,"passMarks":40},{"name":"ধর্ম ও নৈতিক শিক্ষা","fullMarks":100,"passMarks":40}]'::JSONB),
    (p_school_id, 4, 'চতুর্থ শ্রেণি', '[{"name":"বাংলা","fullMarks":100,"passMarks":40},{"name":"English","fullMarks":100,"passMarks":40},{"name":"গণিত","fullMarks":100,"passMarks":40},{"name":"প্রাথমিক বিজ্ঞান","fullMarks":100,"passMarks":40},{"name":"বাংলাদেশ ও বিশ্বপরিচয়","fullMarks":100,"passMarks":40},{"name":"ধর্ম ও নৈতিক শিক্ষা","fullMarks":100,"passMarks":40}]'::JSONB),
    (p_school_id, 5, 'পঞ্চম শ্রেণি', '[{"name":"বাংলা","fullMarks":100,"passMarks":40},{"name":"English","fullMarks":100,"passMarks":40},{"name":"গণিত","fullMarks":100,"passMarks":40},{"name":"প্রাথমিক বিজ্ঞান","fullMarks":100,"passMarks":40},{"name":"বাংলাদেশ ও বিশ্বপরিচয়","fullMarks":100,"passMarks":40},{"name":"ধর্ম ও নৈতিক শিক্ষা","fullMarks":100,"passMarks":40}]'::JSONB)
  ON CONFLICT (school_id, id) DO NOTHING;

  INSERT INTO public.grading_scale (school_id, grade, min_pct, max_pct, gpa, remark)
  VALUES
    (p_school_id, 'A+', 80, 100, 5.0, 'অসাধারণ'),
    (p_school_id, 'A', 70, 79, 4.0, 'অতি উত্তম'),
    (p_school_id, 'A-', 60, 69, 3.5, 'উত্তম'),
    (p_school_id, 'B', 50, 59, 3.0, 'ভালো'),
    (p_school_id, 'C', 40, 49, 2.0, 'সন্তোষজনক'),
    (p_school_id, 'D', 33, 39, 1.0, 'গ্রহণযোগ্য'),
    (p_school_id, 'F', 0, 32, 0.0, 'উন্নতির জন্য বিশেষ যত্ন প্রয়োজন')
  ON CONFLICT (school_id, grade) DO NOTHING;
END;
$$;

-- 4. Fix auth signup trigger so new-school signups create their isolated school & admin profile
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

  -- Provision new school row + default classes/grading when creating a new school
  IF v_school_mode = 'create' OR NOT EXISTS (SELECT 1 FROM public.schools WHERE id = v_school_id) THEN
    INSERT INTO public.schools (
      id, name, village, post_office, upazila, district, academic_year, version, updated_at
    )
    VALUES (
      v_school_id,
      COALESCE(v_school_name, 'সরকারি প্রাথমিক বিদ্যালয়'),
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

  v_full_name := NULLIF(
    BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', '')),
    ''
  );
  IF v_full_name IS NULL THEN
    v_full_name := CASE
      WHEN v_is_primary_admin THEN 'মোঃ ইউসুফ আলী'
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

-- 5. Allow Master Admin to update any profile across any school in enforce_profile_non_escalation
CREATE OR REPLACE FUNCTION app.enforce_profile_non_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  caller_role app.app_role;
  has_approved_admin BOOLEAN;
  v_is_primary_admin BOOLEAN;
BEGIN
  v_is_primary_admin := (LOWER(COALESCE(NEW.email, '')) = 'yusufdupsc1@gmail.com');

  IF TG_OP = 'INSERT' THEN
    IF app.is_master_admin() THEN
      RETURN NEW;
    END IF;
    caller_role := app.current_role();
    IF caller_role IS DISTINCT FROM 'admin'::app.app_role THEN
      IF auth.uid() IS NULL AND NEW.role = 'admin'::app.app_role AND NEW.approved = TRUE THEN
        IF v_is_primary_admin THEN
          RETURN NEW;
        END IF;

        SELECT EXISTS (
          SELECT 1
          FROM public.profiles
          WHERE school_id = NEW.school_id
            AND role = 'admin'::app.app_role
            AND approved = TRUE
        ) INTO has_approved_admin;

        IF NOT has_approved_admin THEN
          RETURN NEW;
        END IF;
      END IF;

      NEW.role := 'teacher'::app.app_role;
      NEW.approved := FALSE;
      NEW.assigned_class_ids := '{}'::INTEGER[];
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF LOWER(COALESCE(OLD.email, '')) = 'yusufdupsc1@gmail.com' THEN
      NEW.role := 'admin'::app.app_role;
      NEW.approved := TRUE;
      IF COALESCE(array_length(NEW.assigned_class_ids, 1), 0) = 0 THEN
        NEW.assigned_class_ids := ARRAY[1, 2, 3, 4, 5];
      END IF;
      RETURN NEW;
    END IF;

    IF app.is_master_admin() THEN
      RETURN NEW;
    END IF;

    caller_role := app.current_role();
    IF caller_role IS DISTINCT FROM 'admin'::app.app_role THEN
      IF NEW.role IS DISTINCT FROM OLD.role
         OR NEW.approved IS DISTINCT FROM OLD.approved
         OR NEW.assigned_class_ids IS DISTINCT FROM OLD.assigned_class_ids
         OR NEW.school_id IS DISTINCT FROM OLD.school_id THEN
        RAISE EXCEPTION 'Only an approved school admin may modify role, approval, school_id, or class assignments'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Master Admin RPC 1: Global Cockpit Overview (All Schools, Users, Telemetry, Audit Logs)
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
      COALESCE(s.name, p.school_id) AS school_name,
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

-- 7. Master Admin RPC 2: Create New School
CREATE OR REPLACE FUNCTION public.master_create_school(
  p_school_id TEXT,
  p_name TEXT,
  p_emis TEXT DEFAULT '',
  p_village TEXT DEFAULT '',
  p_upazila TEXT DEFAULT '',
  p_district TEXT DEFAULT '',
  p_academic_year INTEGER DEFAULT 2027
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
    id, name, emis, village, post_office, upazila, district, academic_year, is_suspended, version, updated_at
  )
  VALUES (
    v_id,
    BTRIM(p_name),
    COALESCE(BTRIM(p_emis), ''),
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

-- 8. Master Admin RPC 3: Edit / Modify / Suspend School
CREATE OR REPLACE FUNCTION public.master_update_school(
  p_school_id TEXT,
  p_name TEXT DEFAULT NULL,
  p_emis TEXT DEFAULT NULL,
  p_village TEXT DEFAULT NULL,
  p_upazila TEXT DEFAULT NULL,
  p_district TEXT DEFAULT NULL,
  p_academic_year INTEGER DEFAULT NULL,
  p_is_suspended BOOLEAN DEFAULT NULL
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

-- 9. Master Admin RPC 4: Delete Non-Primary School (Full Cascade)
CREATE OR REPLACE FUNCTION public.master_delete_school(p_school_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  IF p_school_id = 'school' THEN
    RAISE EXCEPTION 'Primary school cannot be deleted' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.attendance WHERE school_id = p_school_id;
  DELETE FROM public.fln_phases WHERE school_id = p_school_id;
  DELETE FROM public.mtr_records WHERE school_id = p_school_id;
  DELETE FROM public.students WHERE school_id = p_school_id;
  DELETE FROM public.grading_scale WHERE school_id = p_school_id;
  DELETE FROM public.classes WHERE school_id = p_school_id;
  DELETE FROM public.processed_ops WHERE school_id = p_school_id;
  DELETE FROM public.profiles WHERE school_id = p_school_id AND LOWER(email) <> 'yusufdupsc1@gmail.com';
  DELETE FROM public.schools WHERE id = p_school_id;

  RETURN jsonb_build_object('deleted', TRUE, 'school_id', p_school_id);
END;
$$;

-- 10. Master Admin RPC 5: Manage Any User's Role, Approval & School Access
CREATE OR REPLACE FUNCTION public.master_manage_user(
  p_user_id UUID,
  p_school_id TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_approved BOOLEAN DEFAULT NULL,
  p_assigned_class_ids INTEGER[] DEFAULT NULL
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

  UPDATE public.profiles
  SET
    school_id = COALESCE(NULLIF(BTRIM(p_school_id), ''), school_id),
    role = COALESCE(p_role::app.app_role, role),
    approved = COALESCE(p_approved, approved),
    assigned_class_ids = COALESCE(p_assigned_class_ids, assigned_class_ids),
    updated_at = NOW()
  WHERE id = p_user_id
  RETURNING to_jsonb(profiles.*) INTO v_row;

  IF v_row IS NULL THEN
    RAISE EXCEPTION 'User profile not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

-- 11. Master Admin RPC 6: 1-Click Jarvis Database Repair & Hygiene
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

  -- A. Ensure every school referenced by profiles exists and has default classes/scale
  FOR v_rec IN
    SELECT DISTINCT p.school_id
    FROM public.profiles p
    WHERE p.school_id IS NOT NULL AND p.school_id <> ''
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.schools WHERE id = v_rec.school_id) THEN
      INSERT INTO public.schools (id, name, academic_year, version, updated_at)
      VALUES (v_rec.school_id, 'নতুন সরকারি প্রাথমিক বিদ্যালয়', EXTRACT(YEAR FROM NOW())::INTEGER, 1, NOW())
      ON CONFLICT (id) DO NOTHING;
      v_schools_seeded := v_schools_seeded + 1;
    END IF;
    PERFORM app.seed_school_defaults(v_rec.school_id);
  END LOOP;

  -- B. Reconcile stale student.attendance cache against live public.attendance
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
  updated AS (
    UPDATE public.students s
    SET attendance = sub.live_pct,
        version = s.version + 1,
        updated_at = NOW()
    FROM (
      SELECT st.school_id, st.id AS student_id, a.live_pct
      FROM public.students st
      LEFT JOIN agg a ON a.school_id = st.school_id AND a.student_id = st.id
    ) sub
    WHERE s.school_id = sub.school_id
      AND s.id = sub.student_id
      AND s.attendance IS DISTINCT FROM sub.live_pct
    RETURNING s.id
  )
  SELECT COUNT(*)::INTEGER INTO v_attendance_fixed FROM updated;

  -- C. Purge expired processed_ops
  WITH deleted_ops AS (
    DELETE FROM public.processed_ops
    WHERE expires_at < NOW()
    RETURNING op_id
  )
  SELECT COUNT(*)::INTEGER INTO v_ops_purged FROM deleted_ops;

  RETURN jsonb_build_object(
    'attendance_reconciled', v_attendance_fixed,
    'expired_ops_purged', v_ops_purged,
    'schools_repaired', v_schools_seeded,
    'repaired_at', NOW()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_get_cockpit_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_create_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_update_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_delete_school(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_manage_user(UUID, TEXT, TEXT, BOOLEAN, INTEGER[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.master_repair_database() TO authenticated;

COMMIT;
