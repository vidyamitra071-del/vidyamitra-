
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint AS c
    JOIN pg_class AS r ON r.oid = c.conrelid
    JOIN pg_namespace AS n ON n.oid = r.relnamespace
    WHERE n.nspname = 'public'
      AND r.relname = 'profiles'
      AND c.contype = 'f'
      AND pg_get_constraintdef(c.oid) LIKE '%REFERENCES auth.users(id)%'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_auth_users_id_fk
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NULL OR btrim(NEW.email) = '' THEN
    RAISE EXCEPTION 'Auth user email is required';
  END IF;

  INSERT INTO public.profiles (id, name, email, role, account_status)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'name', ''), 'User'),
    lower(btrim(NEW.email)),
    'learner',
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
--> statement-breakpoint

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_auth_user();
--> statement-breakpoint

INSERT INTO public.profiles (id, name, email, role, account_status)
SELECT
  u.id,
  COALESCE(NULLIF(u.raw_user_meta_data ->> 'name', ''), 'User'),
  lower(btrim(u.email)),
  'learner',
  'active'
FROM auth.users AS u
WHERE u.email IS NOT NULL
  AND btrim(u.email) <> ''
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.is_active_profile()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
  );
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.is_learner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
      AND p.role = 'learner'
  );
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.is_tutor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
      AND p.role = 'tutor'
  );
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.is_designated_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    JOIN auth.users AS u ON u.id = p.id
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
      AND p.role = 'admin'
      AND lower(u.email) = 'vidyamitra071@gmail.com'
  );
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.is_active_profile() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_learner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_tutor() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_designated_admin() FROM PUBLIC;
--> statement-breakpoint

GRANT EXECUTE ON FUNCTION public.is_active_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_learner() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_tutor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_designated_admin() TO authenticated;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_roles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  jwt_role text;
  auth_email text;
BEGIN
  jwt_role := COALESCE(auth.jwt() ->> 'role', '');

  SELECT lower(u.email)
  INTO auth_email
  FROM auth.users AS u
  WHERE u.id = NEW.id;

  IF NEW.role = 'admin' THEN
    IF jwt_role <> 'service_role'
       OR auth_email IS DISTINCT FROM 'vidyamitra071@gmail.com'
    THEN
      RAISE EXCEPTION
        'Only the designated Admin bootstrap process may assign Admin';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.role = 'admin'
     AND NEW.role IS DISTINCT FROM 'admin'
     AND jwt_role <> 'service_role'
  THEN
    RAISE EXCEPTION
      'The designated Admin role cannot be removed through client access';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.protect_profile_privileged_roles() FROM PUBLIC;
--> statement-breakpoint

DROP TRIGGER IF EXISTS protect_profile_privileged_roles ON public.profiles;
--> statement-breakpoint

CREATE TRIGGER protect_profile_privileged_roles
BEFORE INSERT OR UPDATE OF role ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_profile_privileged_roles();
