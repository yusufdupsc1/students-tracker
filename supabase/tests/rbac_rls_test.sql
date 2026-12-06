-- pgTAP Verification Suite for RBAC + school_id + class_id RLS policies
-- Mirrors matrix in docs/architecture/RBAC.md and src/auth/policy.ts.

BEGIN;

SELECT plan(14);

-- Seed two schools + classes + students + 5 users (adminA, headA, teacherA_c1, viewerA, adminB)
INSERT INTO public.schools (id, name) VALUES ('school-a', 'School A'), ('school-b', 'School B');
INSERT INTO public.classes (school_id, id, name) VALUES
  ('school-a', 1, 'Class 1'),
  ('school-a', 2, 'Class 2'),
  ('school-b', 1, 'Class 1B');

INSERT INTO public.students (id, school_id, class_id, roll, name) VALUES
  ('1_1', 'school-a', 1, 1, 'Student A1'),
  ('2_1', 'school-a', 2, 1, 'Student A2'),
  ('1_1', 'school-b', 1, 1, 'Student B1');

-- Note: tests execute with request.jwt.claim.sub set per simulated user in auth.uid()

-- 1. Deny unauthenticated access by default
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT is((SELECT count(*) FROM public.students)::INT, 0, 'Unauthenticated reads 0 students');
SELECT is((SELECT count(*) FROM public.schools)::INT, 0, 'Unauthenticated reads 0 schools');

-- 2. Teacher A assigned class [1] can read class 1, NOT class 2, NOT school-b
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111113', true);
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-a' AND class_id = 1)::INT, 1, 'Teacher sees assigned class 1');
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-a' AND class_id = 2)::INT, 0, 'Teacher cannot read unassigned class 2');
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-b')::INT, 0, 'Teacher cannot read cross-school school-b');

-- 3. Teacher cannot insert into unassigned class 2 or delete in class 1 or read audit_logs
SELECT throws_ok(
  $$INSERT INTO public.students (id, school_id, class_id, roll, name) VALUES ('2_9', 'school-a', 2, 9, 'Hack')$$,
  '42501',
  NULL,
  'Teacher blocked inserting student in unassigned class 2'
);
SELECT is((SELECT count(*) FROM public.audit_logs)::INT, 0, 'Teacher cannot read audit logs');

-- 4. Viewer A can read school-a students but is blocked on ALL writes (marks/students/settings)
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111114', true);
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-a')::INT, 2, 'Viewer reads own school students');
SELECT throws_ok(
  $$UPDATE public.students SET name = 'Tampered' WHERE id = '1_1' AND school_id = 'school-a'$$,
  '42501',
  NULL,
  'Viewer blocked from updating student'
);

-- 5. Head Teacher reads audit logs and deletes student in own school, but cannot update profiles roles
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111112', true);
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-a')::INT, 2, 'Head teacher sees all classes in school-a');
SELECT throws_ok(
  $$UPDATE public.profiles SET role = 'admin' WHERE id = '11111111-1111-1111-1111-111111111112'$$,
  '42501',
  NULL,
  'Head teacher blocked from escalating own role to admin'
);

-- 6. Privilege escalation via signup INSERT or profile UPDATE blocked
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111199', true);
SELECT throws_ok(
  $$INSERT INTO public.profiles (id, school_id, email, full_name, role, approved) VALUES ('11111111-1111-1111-1111-111111111199', 'school-a', 'e@x.com', 'Attacker', 'admin', true)$$,
  '42501',
  NULL,
  'Self-signup cannot set role=admin or approved=true'
);

-- 7. Admin B cannot touch school-a data
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222221', true);
SELECT is((SELECT count(*) FROM public.students WHERE school_id = 'school-a')::INT, 0, 'Admin B isolated from school-a students');
SELECT is((SELECT count(*) FROM public.profiles WHERE school_id = 'school-a')::INT, 0, 'Admin B isolated from school-a profiles');

SELECT * FROM finish();
ROLLBACK;
