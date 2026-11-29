-- Supabase RBAC + School/Class Scope RLS Migration
-- Mirrors `docs/architecture/RBAC.md` and `src/auth/policy.ts`.
-- Deny-by-default: RLS enabled and FORCED on every domain table; no permissive catch-all policies.

BEGIN;

CREATE SCHEMA IF NOT EXISTS app;

-- Roles enum matching src/auth/policy.ts (`admin | head_teacher | teacher | viewer`)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE app.app_role AS ENUM ('admin', 'head_teacher', 'teacher', 'viewer');
  END IF;
END $$;

-- Verified server-backed profiles table (role/approved/class scope are NEVER writable by non-admin users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role app.app_role NOT NULL DEFAULT 'teacher',
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_class_ids INTEGER[] NOT NULL DEFAULT '{}'::INTEGER[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  village TEXT NOT NULL DEFAULT '',
  post_office TEXT NOT NULL DEFAULT '',
  upazila TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  term_weights JSONB,
  at_risk_cutoff NUMERIC,
  on_track_cutoff NUMERIC,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.grading_scale (
  school_id TEXT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  min_percent NUMERIC NOT NULL CHECK (min_percent >= 0 AND min_percent <= 100),
  gpa NUMERIC NOT NULL CHECK (gpa >= 0 AND gpa <= 5),
  grade TEXT NOT NULL,
  remark TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (school_id, min_percent)
);

CREATE TABLE IF NOT EXISTS public.classes (
  school_id TEXT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  id INTEGER NOT NULL CHECK (id >= 1 AND id <= 12),
  name TEXT NOT NULL,
  subjects JSONB NOT NULL DEFAULT '[]'::JSONB,
  PRIMARY KEY (school_id, id)
);

CREATE TABLE IF NOT EXISTS public.students (
  id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  class_id INTEGER NOT NULL,
  roll INTEGER NOT NULL CHECK (roll >= 1),
  name TEXT NOT NULL,
  attendance NUMERIC CHECK (attendance IS NULL OR (attendance >= 0 AND attendance <= 100)),
  marks JSONB NOT NULL DEFAULT '{}'::JSONB,
  term_marks JSONB NOT NULL DEFAULT '{}'::JSONB,
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, class_id, roll),
  FOREIGN KEY (school_id, class_id) REFERENCES public.classes(school_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.attendance (
  id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  class_id INTEGER NOT NULL,
  date DATE NOT NULL CHECK (date <= CURRENT_DATE),
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'leave')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, id),
  UNIQUE (school_id, student_id, date),
  FOREIGN KEY (school_id, student_id) REFERENCES public.students(school_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.fln_phases (
  id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  class_id INTEGER NOT NULL,
  roll INTEGER NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('baseline', 'midline', 'endline')),
  subject TEXT NOT NULL CHECK (subject IN ('bangla', 'math', 'english')),
  scores JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES public.students(school_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.mtr_records (
  id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  class_id INTEGER NOT NULL,
  roll INTEGER NOT NULL,
  bangla_reading TEXT NOT NULL CHECK (bangla_reading IN ('yes', 'no', 'unassessed')),
  math_four_rules TEXT NOT NULL CHECK (math_four_rules IN ('yes', 'no', 'unassessed')),
  english_reading TEXT NOT NULL CHECK (english_reading IN ('yes', 'no', 'unassessed')),
  phase TEXT CHECK (phase IS NULL OR phase IN ('baseline', 'midline', 'endline')),
  PRIMARY KEY (school_id, id),
  FOREIGN KEY (school_id, student_id) REFERENCES public.students(school_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  school_id TEXT NOT NULL,
  actor_id UUID NOT NULL,
  actor_role app.app_role NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  class_id INTEGER,
  before_hash TEXT NOT NULL,
  after_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper functions reading ONLY verified DB state for auth.uid() (never client JWT role claims)
CREATE OR REPLACE FUNCTION app.current_school_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.id = auth.uid() AND p.approved = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.current_role()
RETURNS app.app_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid() AND p.approved = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app.is_approved_member(target_school_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.approved = TRUE
      AND p.school_id = target_school_id
  );
$$;

CREATE OR REPLACE FUNCTION app.has_class_access(target_school_id TEXT, target_class_id INTEGER)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.approved = TRUE
      AND p.school_id = target_school_id
      AND (
        p.role IN ('admin', 'head_teacher', 'viewer')
        OR (p.role = 'teacher' AND target_class_id = ANY(p.assigned_class_ids))
      )
  );
$$;

-- Enforce non-escalation on signup / profile trigger: self-signup ALWAYS starts unapproved `teacher` with `{}` classes
CREATE OR REPLACE FUNCTION app.enforce_profile_non_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  caller_role app.app_role;
BEGIN
  IF TG_OP = 'INSERT' THEN
    caller_role := app.current_role();
    IF caller_role IS DISTINCT FROM 'admin'::app.app_role THEN
      NEW.role := 'teacher'::app.app_role;
      NEW.approved := FALSE;
      NEW.assigned_class_ids := '{}'::INTEGER[];
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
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

DROP TRIGGER IF EXISTS trg_profiles_non_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_non_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION app.enforce_profile_non_escalation();

-- Enable & FORCE RLS on EVERY table (deny-by-default)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools FORCE ROW LEVEL SECURITY;

ALTER TABLE public.grading_scale ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grading_scale FORCE ROW LEVEL SECURITY;

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes FORCE ROW LEVEL SECURITY;

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students FORCE ROW LEVEL SECURITY;

ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance FORCE ROW LEVEL SECURITY;

ALTER TABLE public.fln_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fln_phases FORCE ROW LEVEL SECURITY;

ALTER TABLE public.mtr_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mtr_records FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- ── PROFILES / USERS (`admin`: manage; `head_teacher`: read school; self: read own row) ──
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR (
      app.is_approved_member(school_id)
      AND app.current_role() IN ('admin', 'head_teacher')
    )
  );

CREATE POLICY profiles_insert_self_or_admin ON public.profiles
  FOR INSERT WITH CHECK (
    (id = auth.uid() AND role = 'teacher' AND approved = FALSE AND assigned_class_ids = '{}'::INTEGER[])
    OR (app.is_approved_member(school_id) AND app.current_role() = 'admin')
  );

CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE
  USING (app.is_approved_member(school_id) AND app.current_role() = 'admin')
  WITH CHECK (app.is_approved_member(school_id) AND app.current_role() = 'admin');

CREATE POLICY profiles_delete_admin ON public.profiles
  FOR DELETE USING (
    app.is_approved_member(school_id)
    AND app.current_role() = 'admin'
    AND id <> auth.uid()
  );

-- ── SCHOOLS / SETTINGS (`read`: all members; `update`: admin | head_teacher; `delete`: admin) ──
CREATE POLICY schools_select ON public.schools
  FOR SELECT USING (app.is_approved_member(id));

CREATE POLICY schools_update ON public.schools
  FOR UPDATE
  USING (app.is_approved_member(id) AND app.current_role() IN ('admin', 'head_teacher'))
  WITH CHECK (app.is_approved_member(id) AND app.current_role() IN ('admin', 'head_teacher'));

CREATE POLICY schools_delete_admin ON public.schools
  FOR DELETE USING (app.is_approved_member(id) AND app.current_role() = 'admin');

-- ── GRADING SCALE (`read`: all members; write: admin | head_teacher) ──
CREATE POLICY grading_scale_select ON public.grading_scale
  FOR SELECT USING (app.is_approved_member(school_id));

CREATE POLICY grading_scale_write ON public.grading_scale
  FOR ALL
  USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'))
  WITH CHECK (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));

-- ── CLASSES (`read`: school members w/ class scope; write: admin | head_teacher) ──
CREATE POLICY classes_select ON public.classes
  FOR SELECT USING (app.has_class_access(school_id, id));

CREATE POLICY classes_write ON public.classes
  FOR ALL
  USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'))
  WITH CHECK (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));

-- ── STUDENTS (admin/head_teacher: full; teacher: R/C/U assigned classes only; viewer: R only) ──
CREATE POLICY students_select ON public.students
  FOR SELECT USING (app.has_class_access(school_id, class_id));

CREATE POLICY students_insert ON public.students
  FOR INSERT WITH CHECK (
    app.has_class_access(school_id, class_id)
    AND app.current_role() IN ('admin', 'head_teacher', 'teacher')
  );

CREATE POLICY students_update ON public.students
  FOR UPDATE
  USING (
    app.has_class_access(school_id, class_id)
    AND app.current_role() IN ('admin', 'head_teacher', 'teacher')
  )
  WITH CHECK (
    app.has_class_access(school_id, class_id)
    AND app.current_role() IN ('admin', 'head_teacher', 'teacher')
  );

CREATE POLICY students_delete ON public.students
  FOR DELETE USING (
    app.is_approved_member(school_id)
    AND app.current_role() IN ('admin', 'head_teacher')
  );

-- ── ATTENDANCE / FLN / MTR (admin/head_teacher: full; teacher: R/C/U assigned classes only; viewer: R) ──
CREATE POLICY attendance_select ON public.attendance
  FOR SELECT USING (app.has_class_access(school_id, class_id));
CREATE POLICY attendance_insert ON public.attendance
  FOR INSERT WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY attendance_update ON public.attendance
  FOR UPDATE
  USING (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'))
  WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY attendance_delete ON public.attendance
  FOR DELETE USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));

CREATE POLICY fln_select ON public.fln_phases
  FOR SELECT USING (app.has_class_access(school_id, class_id));
CREATE POLICY fln_insert ON public.fln_phases
  FOR INSERT WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY fln_update ON public.fln_phases
  FOR UPDATE
  USING (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'))
  WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY fln_delete ON public.fln_phases
  FOR DELETE USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));

CREATE POLICY mtr_select ON public.mtr_records
  FOR SELECT USING (app.has_class_access(school_id, class_id));
CREATE POLICY mtr_insert ON public.mtr_records
  FOR INSERT WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY mtr_update ON public.mtr_records
  FOR UPDATE
  USING (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'))
  WITH CHECK (app.has_class_access(school_id, class_id) AND app.current_role() IN ('admin', 'head_teacher', 'teacher'));
CREATE POLICY mtr_delete ON public.mtr_records
  FOR DELETE USING (app.is_approved_member(school_id) AND app.current_role() IN ('admin', 'head_teacher'));

-- ── AUDIT LOGS (append-only for approved school members during authorized actions; select: admin | head_teacher) ──
CREATE POLICY audit_logs_select ON public.audit_logs
  FOR SELECT USING (
    app.is_approved_member(school_id)
    AND app.current_role() IN ('admin', 'head_teacher')
  );

CREATE POLICY audit_logs_insert ON public.audit_logs
  FOR INSERT WITH CHECK (
    app.is_approved_member(school_id)
    AND actor_id = auth.uid()
    AND actor_role = app.current_role()
  );

COMMIT;
