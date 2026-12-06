-- 1. Fix bootstrap admin promotion so app.handle_new_auth_user() is not downgraded
--    by trg_profiles_non_escalation when inserting the very first school admin.
--    Client-authenticated inserts (auth.uid() IS NOT NULL) and all subsequent signups
--    once an approved admin exists remain strictly forced to unapproved 'teacher'.

CREATE OR REPLACE FUNCTION app.enforce_profile_non_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  caller_role app.app_role;
  has_approved_admin BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    caller_role := app.current_role();
    IF caller_role IS DISTINCT FROM 'admin'::app.app_role THEN
      -- Allow initial school bootstrap when invoked by SECURITY DEFINER auth trigger
      -- or privileged DB admin (auth.uid() IS NULL) and no approved admin exists yet.
      IF auth.uid() IS NULL AND NEW.role = 'admin'::app.app_role AND NEW.approved = TRUE THEN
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

-- 2. Enable Supabase Realtime Postgres Changes streaming for live cross-device sync.
--    REPLICA IDENTITY FULL ensures DELETE payloads carry school_id and id for RLS filtering.
ALTER TABLE public.schools REPLICA IDENTITY FULL;
ALTER TABLE public.students REPLICA IDENTITY FULL;
ALTER TABLE public.attendance REPLICA IDENTITY FULL;
ALTER TABLE public.fln_phases REPLICA IDENTITY FULL;
ALTER TABLE public.mtr_records REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY[
      'public.schools',
      'public.students',
      'public.attendance',
      'public.fln_phases',
      'public.mtr_records'
    ]
    LOOP
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %s', tbl);
      EXCEPTION
        WHEN duplicate_object THEN
          NULL;
      END;
    END LOOP;
  END IF;
END $$;
