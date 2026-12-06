CREATE TABLE "learners" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutors" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learners" ADD CONSTRAINT "learners_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tutors" ADD CONSTRAINT "tutors_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.tutor_profiles AS tutor
    JOIN public.learner_profiles AS learner
      ON learner."userId" = tutor."userId"
  ) THEN
    RAISE EXCEPTION 'A user cannot have both learner and tutor profiles';
  END IF;
END;
$$;
--> statement-breakpoint

UPDATE public.profiles AS profile
SET role = 'tutor',
    updated_at = NOW()
WHERE profile.role = 'learner'
  AND (
    EXISTS (
      SELECT 1
      FROM public.tutor_profiles AS tutor
      WHERE tutor."userId" = profile.id
    )
    OR EXISTS (
      SELECT 1
      FROM auth.users AS auth_user
      WHERE auth_user.id = profile.id
        AND auth_user.raw_user_meta_data ->> 'role' = 'tutor'
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.learner_profiles AS learner
    WHERE learner."userId" = profile.id
  );
--> statement-breakpoint

INSERT INTO public.tutors (user_id)
SELECT id FROM public.profiles WHERE role = 'tutor'
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO public.learners (user_id)
SELECT id FROM public.profiles WHERE role = 'learner'
ON CONFLICT DO NOTHING;
--> statement-breakpoint

ALTER TABLE public.learners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.learners, public.tutors FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.learners, public.tutors TO service_role;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.prevent_duplicate_role_identities()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  profile_role text;
BEGIN
  SELECT role
  INTO profile_role
  FROM public.profiles
  WHERE id = NEW.user_id;

  IF NOT (
    (TG_TABLE_NAME = 'tutors' AND profile_role = 'tutor')
    OR (TG_TABLE_NAME = 'learners' AND profile_role = 'learner')
  ) THEN
    RAISE EXCEPTION 'Role identity must match the account role';
  END IF;

  IF TG_TABLE_NAME = 'tutors' AND EXISTS (
    SELECT 1 FROM public.learners WHERE user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'A user cannot have both learner and tutor identities';
  END IF;

  IF TG_TABLE_NAME = 'learners' AND EXISTS (
    SELECT 1 FROM public.tutors WHERE user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'A user cannot have both learner and tutor identities';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.prevent_duplicate_role_identities() FROM PUBLIC;
--> statement-breakpoint

CREATE TRIGGER validate_tutor_identity
BEFORE INSERT OR UPDATE ON public.tutors
FOR EACH ROW EXECUTE FUNCTION public.prevent_duplicate_role_identities();
--> statement-breakpoint

CREATE TRIGGER validate_learner_identity
BEFORE INSERT OR UPDATE ON public.learners
FOR EACH ROW EXECUTE FUNCTION public.prevent_duplicate_role_identities();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assigned_role text;
BEGIN
  IF NEW.email IS NULL OR btrim(NEW.email) = '' THEN
    RAISE EXCEPTION 'Auth user email is required';
  END IF;

  assigned_role := CASE
    WHEN NEW.raw_user_meta_data ->> 'role' = 'tutor' THEN 'tutor'
    ELSE 'learner'
  END;

  INSERT INTO public.profiles (id, name, email, role, account_status)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'name', ''), 'User'),
    lower(btrim(NEW.email)),
    assigned_role,
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  IF assigned_role = 'tutor' THEN
    INSERT INTO public.tutors (user_id) VALUES (NEW.id)
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.learners (user_id) VALUES (NEW.id)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
