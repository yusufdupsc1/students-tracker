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

NOTIFY pgrst, 'reload schema';
