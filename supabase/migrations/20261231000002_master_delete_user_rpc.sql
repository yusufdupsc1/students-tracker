-- Master Admin RPC: Delete User (Profile + Auth Account)
-- Strictly guarded by app.is_master_admin() and prevents deleting the Master Admin account.

CREATE OR REPLACE FUNCTION public.master_delete_user(
  p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, app, auth
AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF NOT app.is_master_admin() THEN
    RAISE EXCEPTION 'Forbidden: Master Admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT email INTO v_email FROM public.profiles WHERE id = p_user_id;
  IF v_email IS NULL THEN
    SELECT email INTO v_email FROM auth.users WHERE id = p_user_id;
  END IF;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'User not found' USING ERRCODE = 'P0002';
  END IF;

  IF LOWER(v_email) = 'yusufdupsc1@gmail.com' THEN
    RAISE EXCEPTION 'Cannot delete Master Admin account' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.profiles WHERE id = p_user_id;
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'deleted', TRUE,
    'user_id', p_user_id,
    'email', v_email
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_delete_user(UUID) TO authenticated;
