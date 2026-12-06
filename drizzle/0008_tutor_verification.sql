ALTER TABLE "tutor_profiles" ADD COLUMN "verification_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "verification_reason" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "verification_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "verification_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_verification_reviewed_by_profiles_id_fk" FOREIGN KEY ("verification_reviewed_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_verification_status_check" CHECK ("tutor_profiles"."verification_status" IN ('pending', 'approved', 'rejected', 'corrections_requested'));--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_verification_decision_check" CHECK ((
      ("tutor_profiles"."verification_status" = 'pending'
        AND "tutor_profiles"."verification_reason" IS NULL
        AND "tutor_profiles"."verification_reviewed_by" IS NULL
        AND "tutor_profiles"."verification_reviewed_at" IS NULL)
      OR ("tutor_profiles"."verification_status" = 'approved'
        AND "tutor_profiles"."verification_reason" IS NULL
        AND "tutor_profiles"."verification_reviewed_by" IS NOT NULL
        AND "tutor_profiles"."verification_reviewed_at" IS NOT NULL)
      OR ("tutor_profiles"."verification_status" IN ('rejected', 'corrections_requested')
        AND "tutor_profiles"."verification_reason" IS NOT NULL
        AND btrim("tutor_profiles"."verification_reason") <> ''
        AND "tutor_profiles"."verification_reviewed_by" IS NOT NULL
        AND "tutor_profiles"."verification_reviewed_at" IS NOT NULL)
    ));
--> statement-breakpoint

UPDATE public.tutor_profiles
SET "profilePublished" = FALSE,
    "updatedAt" = NOW()
WHERE verification_status <> 'approved'
  AND "profilePublished" = TRUE;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.protect_tutor_verification_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid;
  actor_role text;
  actor_status text;
  actor_email text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.verification_status IS DISTINCT FROM 'pending'
       OR NEW.verification_reason IS NOT NULL
       OR NEW.verification_reviewed_by IS NOT NULL
       OR NEW.verification_reviewed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New tutor applications must start pending';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.verification_status IS NOT DISTINCT FROM NEW.verification_status
     AND OLD.verification_reason IS NOT DISTINCT FROM NEW.verification_reason
     AND OLD.verification_reviewed_by IS NOT DISTINCT FROM NEW.verification_reviewed_by
     AND OLD.verification_reviewed_at IS NOT DISTINCT FROM NEW.verification_reviewed_at
  THEN
    RETURN NEW;
  END IF;

  actor_id := NULLIF(
    current_setting('vidyamitra.authorized_admin_id', true),
    ''
  )::uuid;

  IF actor_id IS NOT NULL THEN
    SELECT p.role, p.account_status, lower(u.email)
    INTO actor_role, actor_status, actor_email
    FROM public.profiles AS p
    JOIN auth.users AS u ON u.id = p.id
    WHERE p.id = actor_id;

    IF actor_role = 'admin'
       AND actor_status = 'active'
       AND actor_email = 'vidyamitra071@gmail.com'
    THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.profiles AS tutor
        WHERE tutor.id = NEW."userId"
          AND tutor.role = 'tutor'
      ) THEN
        RAISE EXCEPTION 'Verification decisions require a tutor profile';
      END IF;

      IF NEW.verification_reviewed_by IS DISTINCT FROM actor_id
         OR NEW.verification_reviewed_at IS NULL
         OR NEW.verification_status = 'pending'
      THEN
        RAISE EXCEPTION 'A valid Admin decision is required';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  actor_id := NULLIF(
    current_setting('vidyamitra.actor_id', true),
    ''
  )::uuid;

  IF actor_id = NEW."userId"
     AND OLD.verification_status IN ('rejected', 'corrections_requested')
     AND NEW.verification_status = 'pending'
     AND NEW.verification_reason IS NULL
     AND NEW.verification_reviewed_by IS NULL
     AND NEW.verification_reviewed_at IS NULL
     AND EXISTS (
       SELECT 1
       FROM public.profiles AS p
       WHERE p.id = actor_id
         AND p.role = 'tutor'
         AND p.account_status = 'active'
     )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only the designated Admin or the tutor resubmission flow may change verification status';
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION public.protect_tutor_verification_changes() FROM PUBLIC;
--> statement-breakpoint

DROP TRIGGER IF EXISTS protect_tutor_verification_changes
ON public.tutor_profiles;
--> statement-breakpoint

CREATE TRIGGER protect_tutor_verification_changes
BEFORE INSERT OR UPDATE OF
  verification_status,
  verification_reason,
  verification_reviewed_by,
  verification_reviewed_at
ON public.tutor_profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_tutor_verification_changes();
--> statement-breakpoint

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

  IF EXISTS (
    SELECT 1
    FROM public.tutor_skills AS s
    WHERE s."tutorId" = NEW."userId"
      AND s.category = 'academic'
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.tutor_certificates AS c
    WHERE c."tutorId" = NEW."userId"
      AND c.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'An approved certificate is required for an academic tutor profile';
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