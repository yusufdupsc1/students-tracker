-- Replace table-wide UNIQUE(school_id, class_id, roll) on public.students with a
-- partial unique index covering only active (deleted_at IS NULL) rows so soft-deleted
-- or graduated students never block roll numbers for newly promoted classes.

ALTER TABLE public.students
  DROP CONSTRAINT IF EXISTS students_school_id_class_id_roll_key;

CREATE UNIQUE INDEX IF NOT EXISTS students_school_id_class_id_roll_active_key
  ON public.students (school_id, class_id, roll)
  WHERE deleted_at IS NULL;
