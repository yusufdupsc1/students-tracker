-- Bootstrap Supabase Auth -> public.profiles & default school/classes for live outbox sync.
-- Ensures:
-- 1. Default school ('school') and classes (1..5) exist idempotently so student/marks/attendance FKs succeed.
-- 2. First registered auth.users account for a school becomes an approved admin (serialized via advisory lock);
--    all subsequent signups default to unapproved teacher (preserving zero-trust non-escalation).
-- 3. Any pre-existing auth.users rows missing a public.profiles row are backfilled safely.

BEGIN;

-- 1. Idempotent default school & classes (1..5) matching client offline schema
INSERT INTO public.schools (id, name)
VALUES ('school', 'বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.classes (school_id, id, name, subjects)
VALUES
  ('school', 1, 'প্রথম শ্রেণি', '["বাংলা","ইংরেজি","গণিত"]'::JSONB),
  ('school', 2, 'দ্বিতীয় শ্রেণি', '["বাংলা","ইংরেজি","গণিত"]'::JSONB),
  ('school', 3, 'তৃতীয় শ্রেণি', '["বাংলা","ইংরেজি","গণিত","বিজ্ঞান","বাংলাদেশ ও বিশ্বপরিচয়","ধর্ম"]'::JSONB),
  ('school', 4, 'চতুর্থ শ্রেণি', '["বাংলা","ইংরেজি","গণিত","বিজ্ঞান","বাংলাদেশ ও বিশ্বপরিচয়","ধর্ম"]'::JSONB),
  ('school', 5, 'পঞ্চম শ্রেণি', '["বাংলা","ইংরেজি","গণিত","বিজ্ঞান","বাংলাদেশ ও বিশ্বপরিচয়","ধর্ম"]'::JSONB)
ON CONFLICT (school_id, id) DO NOTHING;

-- 2. Secure trigger function: bootstrap public.profiles when an auth.users row is created
CREATE OR REPLACE FUNCTION app.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_school_id TEXT := 'school';
  v_full_name TEXT;
  v_has_admin BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bootstrap_profiles_' || v_school_id));

  v_full_name := NULLIF(
    BTRIM(COALESCE(NEW.raw_user_meta_data->>'full_name', '')),
    ''
  );
  IF v_full_name IS NULL THEN
    v_full_name := SPLIT_PART(COALESCE(NEW.email, 'User'), '@', 1);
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
    LOWER(COALESCE(NEW.email, NEW.id::TEXT || '@local.invalid')),
    v_full_name,
    CASE WHEN NOT v_has_admin THEN 'admin'::app.app_role ELSE 'teacher'::app.app_role END,
    NOT v_has_admin,
    CASE WHEN NOT v_has_admin THEN ARRAY[1, 2, 3, 4, 5] ELSE '{}'::INTEGER[] END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION app.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION app.handle_new_auth_user();

-- 3. Safe backfill for any existing auth.users rows that do not yet have a profile
DO $$
DECLARE
  r RECORD;
  v_has_admin BOOLEAN;
  v_full_name TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bootstrap_profiles_school'));

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE school_id = 'school'
      AND role = 'admin'
      AND approved = TRUE
  ) INTO v_has_admin;

  FOR r IN
    SELECT u.id, u.email, u.raw_user_meta_data
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL
    ORDER BY u.created_at ASC
  LOOP
    v_full_name := NULLIF(
      BTRIM(COALESCE(r.raw_user_meta_data->>'full_name', '')),
      ''
    );
    IF v_full_name IS NULL THEN
      v_full_name := SPLIT_PART(COALESCE(r.email, 'User'), '@', 1);
    END IF;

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
      r.id,
      'school',
      LOWER(COALESCE(r.email, r.id::TEXT || '@local.invalid')),
      v_full_name,
      CASE WHEN NOT v_has_admin THEN 'admin'::app.app_role ELSE 'teacher'::app.app_role END,
      NOT v_has_admin,
      CASE WHEN NOT v_has_admin THEN ARRAY[1, 2, 3, 4, 5] ELSE '{}'::INTEGER[] END
    )
    ON CONFLICT (id) DO NOTHING;

    IF NOT v_has_admin THEN
      v_has_admin := TRUE;
    END IF;
  END LOOP;
END $$;

COMMIT;
