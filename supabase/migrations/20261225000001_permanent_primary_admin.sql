-- Permanent Primary School Admin guard for yusufdupsc1@gmail.com
-- Ensures:
-- 1. Existing profile (if already signed up) is promoted to approved 'admin' with all classes.
-- 2. Future signups via app.handle_new_auth_user() for yusufdupsc1@gmail.com always receive
--    role='admin', approved=TRUE, assigned_class_ids=ARRAY[1,2,3,4,5] even if other admins exist.
-- 3. app.enforce_profile_non_escalation() protects yusufdupsc1@gmail.com from accidental
--    downgrade or unapproval across updates.

BEGIN;

-- 1. Promote existing primary admin profile immediately (idempotent)
UPDATE public.profiles
SET
  role = 'admin'::app.app_role,
  approved = TRUE,
  assigned_class_ids = ARRAY[1, 2, 3, 4, 5],
  updated_at = NOW()
WHERE LOWER(email) = 'yusufdupsc1@gmail.com';

-- 2. Backfill profile if auth.users already has yusufdupsc1@gmail.com without a profile row
INSERT INTO public.profiles (
  id,
  school_id,
  email,
  full_name,
  role,
  approved,
  assigned_class_ids
)
SELECT
  u.id,
  'school',
  LOWER(u.email),
  COALESCE(
    NULLIF(BTRIM(COALESCE(u.raw_user_meta_data->>'full_name', '')), ''),
    'মোঃ ইউসুফ আলী'
  ),
  'admin'::app.app_role,
  TRUE,
  ARRAY[1, 2, 3, 4, 5]
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE LOWER(u.email) = 'yusufdupsc1@gmail.com'
  AND p.id IS NULL
ON CONFLICT (id) DO UPDATE
SET
  role = 'admin'::app.app_role,
  approved = TRUE,
  assigned_class_ids = ARRAY[1, 2, 3, 4, 5],
  updated_at = NOW();

-- 3. Update auth signup trigger so primary admin always boots as approved admin
CREATE OR REPLACE FUNCTION app.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_school_id TEXT := 'school';
  v_email TEXT;
  v_full_name TEXT;
  v_has_admin BOOLEAN;
  v_is_primary_admin BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bootstrap_profiles_' || v_school_id));

  v_email := LOWER(COALESCE(NEW.email, NEW.id::TEXT || '@local.invalid'));
  v_is_primary_admin := (v_email = 'yusufdupsc1@gmail.com');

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

-- 4. Update non-escalation trigger to allow primary admin bootstrap & prevent primary admin lockout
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

COMMIT;
