-- Fix app.seed_school_defaults() to match public.grading_scale schema
-- (columns: school_id, min_percent, gpa, grade, remark; PK: (school_id, min_percent))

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

  INSERT INTO public.grading_scale (school_id, min_percent, gpa, grade, remark)
  VALUES
    (p_school_id, 80, 5.0, 'A+', 'অসাধারণ'),
    (p_school_id, 70, 4.0, 'A', 'অতি উত্তম'),
    (p_school_id, 60, 3.5, 'A-', 'উত্তম'),
    (p_school_id, 50, 3.0, 'B', 'ভালো'),
    (p_school_id, 40, 2.0, 'C', 'সন্তোষজনক'),
    (p_school_id, 33, 1.0, 'D', 'গ্রহণযোগ্য'),
    (p_school_id, 0, 0.0, 'F', 'উন্নতির জন্য বিশেষ যত্ন প্রয়োজন')
  ON CONFLICT (school_id, min_percent) DO NOTHING;
END;
$$;


-- Also harden master_create_school(): dynamic academic_year default & friendly duplicate school_id check
CREATE OR REPLACE FUNCTION public.master_create_school(
  p_school_id TEXT,
  p_name TEXT,
  p_emis TEXT DEFAULT '',
  p_village TEXT DEFAULT '',
  p_upazila TEXT DEFAULT '',
  p_district TEXT DEFAULT '',
  p_academic_year INTEGER DEFAULT NULL,
  p_contact_email TEXT DEFAULT ''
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
  IF v_id = '' OR v_id = '__central__' OR v_id !~ '^[a-z0-9_-]{3,40}$' THEN
    RAISE EXCEPTION 'স্কুল আইডি ৩–৪০ অক্ষরের ছোট হাতের ইংরেজি অক্ষর, সংখ্যা বা হাইফেন হতে হবে।' USING ERRCODE = '22023';
  END IF;
  IF BTRIM(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'বিদ্যালয়ের নাম আবশ্যক।' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.schools WHERE id = v_id) THEN
    RAISE EXCEPTION 'এই স্কুল আইডি (%) ইতিমধ্যে ব্যবহৃত হয়েছে। অন্য আইডি ব্যবহার করুন।', v_id USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.schools (
    id, name, emis, contact_email, village, post_office, upazila, district, academic_year, is_suspended, version, updated_at
  )
  VALUES (
    v_id,
    BTRIM(p_name),
    COALESCE(BTRIM(p_emis), ''),
    LOWER(COALESCE(BTRIM(p_contact_email), '')),
    COALESCE(BTRIM(p_village), ''),
    '',
    COALESCE(BTRIM(p_upazila), ''),
    COALESCE(BTRIM(p_district), ''),
    COALESCE(p_academic_year, EXTRACT(YEAR FROM NOW())::INTEGER),
    FALSE,
    1,
    NOW()
  )
  RETURNING to_jsonb(schools.*) INTO v_row;

  PERFORM app.seed_school_defaults(v_id);
  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_create_school(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
