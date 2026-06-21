-- 20260616000003_admin_user.sql
-- Create default admin user: 0779098808@polenord.local / PoleNord2026!

DO $$
DECLARE
  v_user_id uuid := gen_random_uuid();
  v_email text := '0779098808@polenord.local';
  v_password text := 'PoleNord2026!';
BEGIN
  -- Only insert if the user does not exist yet
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN
    INSERT INTO auth.users (
      id,
      instance_id,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      aud,
      is_super_admin
    )
    VALUES (
      v_user_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      v_email,
      crypt(v_password, gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}',
      '{}',
      now(),
      now(),
      'authenticated',
      false
    );

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_user_id, 'admin'::public.app_role);
  END IF;
END $$;
