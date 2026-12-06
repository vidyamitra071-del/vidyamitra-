ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "mobile_phone" text;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "mobile_verified" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "mobile_otp_sent_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "mobile_otp_expires_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "mobile_verification_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "teaching_mode" text;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "preferred_teaching_location" text;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "languages_known" text[] DEFAULT '{}'::text[] NOT NULL;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "teaching_description" text;
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN IF NOT EXISTS "application_submitted_at" timestamp with time zone;
--> statement-breakpoint

ALTER TABLE "tutor_profiles" DROP CONSTRAINT IF EXISTS "tutor_profiles_verification_status_check";
--> statement-breakpoint
ALTER TABLE "tutor_profiles" DROP CONSTRAINT IF EXISTS "tutor_profiles_verification_decision_check";
--> statement-breakpoint

UPDATE "tutor_profiles"
SET verification_status = 'resubmission_required'
WHERE verification_status = 'corrections_requested';
--> statement-breakpoint

UPDATE "tutor_profiles"
SET verification_status = 'draft'
WHERE verification_status = 'pending'
  AND (
    "application_submitted_at" IS NULL
    OR headline IS NULL
    OR btrim(headline) = ''
    OR bio IS NULL
    OR btrim(bio) = ''
    OR city IS NULL
    OR btrim(city) = ''
  );
--> statement-breakpoint

ALTER TABLE "tutor_profiles"
ALTER COLUMN "verification_status" SET DEFAULT 'draft';
--> statement-breakpoint

ALTER TABLE "tutor_profiles"
ADD CONSTRAINT "tutor_profiles_verification_status_check"
CHECK ("verification_status" IN ('draft', 'pending', 'approved', 'rejected', 'resubmission_required'));
--> statement-breakpoint
ALTER TABLE "tutor_profiles"
ADD CONSTRAINT "tutor_profiles_verification_decision_check"
CHECK (
  ("verification_status" IN ('draft', 'pending')
    AND "verification_reason" IS NULL
    AND "verification_reviewed_by" IS NULL
    AND "verification_reviewed_at" IS NULL)
  OR ("verification_status" = 'approved'
    AND "verification_reason" IS NULL
    AND "verification_reviewed_by" IS NOT NULL
    AND "verification_reviewed_at" IS NOT NULL)
  OR ("verification_status" IN ('rejected', 'resubmission_required')
    AND "verification_reason" IS NOT NULL
    AND btrim("verification_reason") <> ''
    AND "verification_reviewed_by" IS NOT NULL
    AND "verification_reviewed_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "tutor_profiles"
ADD CONSTRAINT "tutor_profiles_mobile_attempts_check"
CHECK ("mobile_verification_attempts" >= 0 AND "mobile_verification_attempts" <= 5);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "tutor_profiles_verification_status_idx"
ON "tutor_profiles" ("verification_status", "application_submitted_at");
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
    IF NEW.verification_status IS DISTINCT FROM 'draft'
       OR NEW.verification_reason IS NOT NULL
       OR NEW.verification_reviewed_by IS NOT NULL
       OR NEW.verification_reviewed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New tutor applications must start as draft';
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

  actor_id := NULLIF(current_setting('vidyamitra.authorized_admin_id', true), '')::uuid;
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
      IF NEW.verification_reviewed_by IS DISTINCT FROM actor_id
         OR NEW.verification_reviewed_at IS NULL
         OR NEW.verification_status = 'draft'
      THEN
        RAISE EXCEPTION 'A valid administrator decision is required';
      END IF;
      RETURN NEW;
    END IF;
  END IF;

  actor_id := NULLIF(current_setting('vidyamitra.actor_id', true), '')::uuid;
  IF actor_id = NEW."userId"
     AND OLD.verification_status IN ('draft', 'rejected', 'resubmission_required')
     AND NEW.verification_status = 'pending'
     AND NEW.verification_reason IS NULL
     AND NEW.verification_reviewed_by IS NULL
     AND NEW.verification_reviewed_at IS NULL
     AND NEW.mobile_verified = TRUE
     AND EXISTS (
       SELECT 1 FROM public.profiles AS p
       WHERE p.id = actor_id
         AND p.role = 'tutor'
         AND p.account_status = 'active'
     )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only the designated administrator or the tutor resubmission flow may change application status';
END;
$$;
