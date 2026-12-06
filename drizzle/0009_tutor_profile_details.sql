ALTER TABLE "tutor_profiles" ADD COLUMN "qualifications" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "profile_photo_path" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "profile_photo_content_type" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_qualifications_length_check" CHECK ("tutor_profiles"."qualifications" IS NULL OR char_length("tutor_profiles"."qualifications") <= 2000);--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_profile_photo_check" CHECK ((
      ("tutor_profiles"."profile_photo_path" IS NULL AND "tutor_profiles"."profile_photo_content_type" IS NULL)
      OR (
        "tutor_profiles"."profile_photo_path" IS NOT NULL
        AND "tutor_profiles"."profile_photo_content_type" IN ('image/jpeg', 'image/png', 'image/webp')
        AND "tutor_profiles"."profile_photo_path" LIKE "tutor_profiles"."userId"::text || '/%'
      )
    ));--> statement-breakpoint

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tutor-photos',
  'tutor-photos',
  FALSE,
  4194304,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;
--> statement-breakpoint

DROP POLICY IF EXISTS tutor_photos_owner_read ON storage.objects;
--> statement-breakpoint
CREATE POLICY tutor_photos_owner_read ON storage.objects
FOR SELECT USING (
  bucket_id = 'tutor-photos'
  AND public.is_tutor()
  AND auth.uid()::text = (storage.foldername(name))[1]
);
--> statement-breakpoint

DROP POLICY IF EXISTS tutor_photos_admin_read ON storage.objects;
--> statement-breakpoint
CREATE POLICY tutor_photos_admin_read ON storage.objects
FOR SELECT USING (
  bucket_id = 'tutor-photos'
  AND public.is_designated_admin()
);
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
  )
  AND (
    NOT EXISTS (
      SELECT 1
      FROM public.tutor_skills AS academic_skill
      WHERE academic_skill."tutorId" = tp."userId"
        AND academic_skill.category = 'academic'
    )
    OR EXISTS (
      SELECT 1
      FROM public.tutor_certificates AS approved_certificate
      WHERE approved_certificate."tutorId" = tp."userId"
        AND approved_certificate.status = 'approved'
    )
  );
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
  verification_change text;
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
  verification_change := NULLIF(
    current_setting('vidyamitra.verification_change', true),
    ''
  );

  IF actor_id = NEW."userId"
     AND (
       OLD.verification_status IN ('rejected', 'corrections_requested')
       OR (
         OLD.verification_status = 'approved'
         AND verification_change = 'material_profile_change'
       )
     )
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

  RAISE EXCEPTION 'Only the designated Admin or an eligible tutor resubmission may change verification status';
END;
$$;