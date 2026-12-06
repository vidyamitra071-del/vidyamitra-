CREATE OR REPLACE FUNCTION public.prevent_unverified_tutor_publication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  authorized_actor_id uuid;
BEGIN
  IF NEW."profilePublished" IS DISTINCT FROM TRUE THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    authorized_actor_id := auth.uid();
  ELSE
    authorized_actor_id := NULLIF(
      current_setting('vidyamitra.actor_id', true),
      ''
    )::uuid;
  END IF;

  IF authorized_actor_id IS NULL
     OR authorized_actor_id IS DISTINCT FROM NEW."userId"
  THEN
    RAISE EXCEPTION 'Authorized tutor ownership is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = NEW."userId"
      AND p.role = 'tutor'
      AND p.account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only active tutors may publish profiles';
  END IF;

  IF NEW.verification_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Tutor verification approval is required before publication';
  END IF;

  IF NEW.headline IS NULL
     OR length(btrim(NEW.headline)) < 8
     OR NEW.bio IS NULL
     OR length(btrim(NEW.bio)) < 40
     OR NEW.city IS NULL
     OR length(btrim(NEW.city)) < 2
     OR NEW."hourlyFee" IS NULL
     OR NEW."demoFee" IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.tutor_skills AS s
       WHERE s."tutorId" = NEW."userId"
         AND length(btrim(s.name)) >= 2
     )
  THEN
    RAISE EXCEPTION 'Complete tutor profile information is required before publication';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE VIEW public.public_tutor_profiles
WITH (
  security_invoker = false,
  security_barrier = true
) AS
SELECT
  tp."userId",
  tp.headline,
  tp.bio,
  tp.city,
  tp."yearsExperience",
  tp."hourlyFee",
  tp."demoFee",
  tp.timezone,
  tp."profilePublished"
FROM public.tutor_profiles AS tp
JOIN public.profiles AS p
  ON p.id = tp."userId"
WHERE tp."profilePublished" = TRUE
  AND tp.verification_status = 'approved'
  AND p.role = 'tutor'
  AND p.account_status = 'active'
  AND length(btrim(COALESCE(tp.headline, ''))) >= 8
  AND length(btrim(COALESCE(tp.bio, ''))) >= 40
  AND length(btrim(COALESCE(tp.city, ''))) >= 2
  AND tp."hourlyFee" IS NOT NULL
  AND tp."demoFee" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.tutor_skills AS s
    WHERE s."tutorId" = tp."userId"
      AND length(btrim(s.name)) >= 2
  );