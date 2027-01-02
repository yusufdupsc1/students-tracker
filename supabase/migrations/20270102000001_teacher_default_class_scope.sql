-- Migration: Backfill default primary classes [1..5] for approved teachers with empty class scope
-- Fixes previously approved assistant teachers whose assigned_class_ids defaulted to {} (view-only).

BEGIN;

UPDATE public.profiles
SET assigned_class_ids = ARRAY[1, 2, 3, 4, 5],
    updated_at = NOW()
WHERE role = 'teacher'
  AND approved = TRUE
  AND (assigned_class_ids IS NULL OR cardinality(assigned_class_ids) = 0);

COMMIT;
