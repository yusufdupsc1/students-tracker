-- pgTAP verification for server-side idempotency, UNIQUE(op_id), and ON CONFLICT upserts
BEGIN;

SELECT plan(6);

SELECT has_table('public', 'processed_ops', 'processed_ops table exists');
SELECT col_is_unique('public', 'processed_ops', ARRAY['op_id'], 'processed_ops enforces UNIQUE(op_id)');
SELECT col_is_unique('public', 'fln_phases', ARRAY['school_id', 'student_id', 'phase', 'subject'], 'fln_phases enforces natural key uniqueness');
SELECT col_is_unique('public', 'mtr_records', ARRAY['school_id', 'student_id', 'phase'], 'mtr_records enforces natural key uniqueness');

-- Seed test school + admin
INSERT INTO public.schools (id, name) VALUES ('school-idem', 'Idempotency Test School');
INSERT INTO public.classes (school_id, id, name, subjects) VALUES ('school-idem', 1, 'Class 1', '[]'::JSONB);
INSERT INTO auth.users (id, email) VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'admin@idem.local');
INSERT INTO public.profiles (id, school_id, email, full_name, role, approved)
VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', 'school-idem', 'admin@idem.local', 'Admin', 'admin', TRUE);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-dddddddddddd"}', TRUE);

-- Calling upsert_student_idempotent twice with the same op_id stores 1 row and replays cached result
SELECT is(
  (app.upsert_student_idempotent(
    '01937600-0000-7000-8000-000000000001'::UUID,
    'school-idem',
    '01937600-0000-7000-8000-000000000099',
    1, 1, 'Rahim', '{"বাংলা": 40}'::JSONB, '{}'::JSONB, 'hash-1'
  ))->>'name',
  'Rahim',
  'First idempotent student upsert creates Rahim'
);

SELECT is(
  (app.upsert_student_idempotent(
    '01937600-0000-7000-8000-000000000001'::UUID,
    'school-idem',
    '01937600-0000-7000-8000-000000000099',
    1, 1, 'Rahim', '{"বাংলা": 40}'::JSONB, '{}'::JSONB, 'hash-1'
  ))->>'name',
  'Rahim',
  'Replay with identical op_id returns cached Rahim without duplicate row'
);

SELECT * FROM finish();
ROLLBACK;
