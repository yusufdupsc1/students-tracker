-- Supabase Server-Side Idempotency (`op_id` deduplication + ON CONFLICT upserts)
-- Mirrors client `db.processedOps` and natural-key unique constraints from Dexie v16.

BEGIN;

-- 1. Natural-key unique constraints across synced academic tables
-- (public.students already has UNIQUE(school_id, class_id, roll) and public.attendance already has UNIQUE(school_id, student_id, date))
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fln_phases_natural_uniq'
  ) THEN
    ALTER TABLE public.fln_phases
      ADD CONSTRAINT fln_phases_natural_uniq
      UNIQUE (school_id, student_id, phase, subject);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mtr_records_natural_uniq'
  ) THEN
    ALTER TABLE public.mtr_records
      ADD CONSTRAINT mtr_records_natural_uniq
      UNIQUE (school_id, student_id, phase);
  END IF;
END $$;

-- 2. Processed command ledger with strict UNIQUE(op_id) + TTL expiration
CREATE TABLE IF NOT EXISTS public.processed_ops (
  op_id UUID NOT NULL,
  school_id TEXT NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL,
  operation TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  result JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  PRIMARY KEY (school_id, op_id),
  CONSTRAINT processed_ops_op_id_unique UNIQUE (op_id)
);

CREATE INDEX IF NOT EXISTS idx_processed_ops_expires_at
  ON public.processed_ops (expires_at);

ALTER TABLE public.processed_ops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_ops FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS processed_ops_select_policy ON public.processed_ops;
CREATE POLICY processed_ops_select_policy ON public.processed_ops
  FOR SELECT
  USING (app.is_approved_member(school_id));

DROP POLICY IF EXISTS processed_ops_insert_policy ON public.processed_ops;
CREATE POLICY processed_ops_insert_policy ON public.processed_ops
  FOR INSERT
  WITH CHECK (
    app.is_approved_member(school_id)
    AND actor_id = auth.uid()
  );

-- 3. Cheap duplicate rejection / exact replay helper using ON CONFLICT (op_id) DO NOTHING
CREATE OR REPLACE FUNCTION app.begin_idempotent_op(
  p_op_id UUID,
  p_school_id TEXT,
  p_operation TEXT,
  p_payload_hash TEXT,
  p_result JSONB DEFAULT '{}'::JSONB
)
RETURNS TABLE(already_processed BOOLEAN, cached_result JSONB)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_existing RECORD;
  v_inserted UUID;
BEGIN
  IF NOT app.is_approved_member(p_school_id) THEN
    RAISE EXCEPTION 'Unauthorized school scope for idempotent operation'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.processed_ops
  WHERE expires_at <= NOW() AND op_id = p_op_id;

  INSERT INTO public.processed_ops (
    op_id, school_id, actor_id, operation, payload_hash, result
  )
  VALUES (
    p_op_id, p_school_id, auth.uid(), p_operation, p_payload_hash, p_result
  )
  ON CONFLICT (op_id) DO NOTHING
  RETURNING op_id INTO v_inserted;

  IF v_inserted IS NOT NULL THEN
    RETURN QUERY SELECT FALSE, p_result;
    RETURN;
  END IF;

  SELECT * INTO v_existing
  FROM public.processed_ops po
  WHERE po.op_id = p_op_id;

  IF v_existing.school_id <> p_school_id
     OR v_existing.operation <> p_operation
     OR v_existing.payload_hash <> p_payload_hash THEN
    RAISE EXCEPTION 'Duplicate op_id % with conflicting payload', p_op_id
      USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT TRUE, v_existing.result;
END;
$$;

-- 4. Idempotent student upsert keyed on (school_id, id) + natural unique index protection
CREATE OR REPLACE FUNCTION app.upsert_student_idempotent(
  p_op_id UUID,
  p_school_id TEXT,
  p_id TEXT,
  p_class_id INTEGER,
  p_roll INTEGER,
  p_name TEXT,
  p_marks JSONB,
  p_term_marks JSONB,
  p_payload_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_gate RECORD;
  v_row JSONB;
BEGIN
  IF NOT app.has_class_access(p_school_id, p_class_id) THEN
    RAISE EXCEPTION 'Forbidden class scope % for school %', p_class_id, p_school_id
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_gate
  FROM app.begin_idempotent_op(
    p_op_id, p_school_id, 'upsert_student', p_payload_hash, '{}'::JSONB
  );

  IF v_gate.already_processed THEN
    RETURN v_gate.cached_result;
  END IF;

  INSERT INTO public.students (
    id, school_id, class_id, roll, name, marks, term_marks
  )
  VALUES (
    p_id, p_school_id, p_class_id, p_roll, p_name, COALESCE(p_marks, '{}'::JSONB), COALESCE(p_term_marks, '{}'::JSONB)
  )
  ON CONFLICT (school_id, id) DO UPDATE
    SET class_id = EXCLUDED.class_id,
        roll = EXCLUDED.roll,
        name = EXCLUDED.name,
        marks = EXCLUDED.marks,
        term_marks = EXCLUDED.term_marks
  RETURNING to_jsonb(students.*) INTO v_row;

  UPDATE public.processed_ops
  SET result = v_row
  WHERE op_id = p_op_id AND school_id = p_school_id;

  RETURN v_row;
END;
$$;

-- 5. Idempotent attendance upsert keyed on natural key (school_id, student_id, date)
CREATE OR REPLACE FUNCTION app.upsert_attendance_idempotent(
  p_op_id UUID,
  p_school_id TEXT,
  p_id TEXT,
  p_student_id TEXT,
  p_class_id INTEGER,
  p_date DATE,
  p_status TEXT,
  p_payload_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_gate RECORD;
  v_row JSONB;
BEGIN
  IF NOT app.has_class_access(p_school_id, p_class_id) THEN
    RAISE EXCEPTION 'Forbidden class scope % for school %', p_class_id, p_school_id
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_gate
  FROM app.begin_idempotent_op(
    p_op_id, p_school_id, 'upsert_attendance', p_payload_hash, '{}'::JSONB
  );

  IF v_gate.already_processed THEN
    RETURN v_gate.cached_result;
  END IF;

  INSERT INTO public.attendance (
    id, school_id, student_id, class_id, date, status, updated_at
  )
  VALUES (
    p_id, p_school_id, p_student_id, p_class_id, p_date, p_status, NOW()
  )
  ON CONFLICT (school_id, student_id, date) DO UPDATE
    SET status = EXCLUDED.status,
        class_id = EXCLUDED.class_id,
        updated_at = NOW()
  RETURNING to_jsonb(attendance.*) INTO v_row;

  UPDATE public.processed_ops
  SET result = v_row
  WHERE op_id = p_op_id AND school_id = p_school_id;

  RETURN v_row;
END;
$$;

COMMIT;
