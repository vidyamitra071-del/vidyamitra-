CREATE TABLE public.tutor_email_verifications (
  user_id uuid PRIMARY KEY,
  email_hash text NOT NULL,
  otp_hash text,
  sent_at timestamp with time zone NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  verified_at timestamp with time zone,
  CONSTRAINT tutor_email_verifications_user_id_profiles_id_fk
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
  CONSTRAINT tutor_email_verifications_email_hash_check
    CHECK (email_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT tutor_email_verifications_otp_hash_check
    CHECK (otp_hash IS NULL OR otp_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT tutor_email_verifications_attempts_check
    CHECK (attempts >= 0 AND attempts <= 5),
  CONSTRAINT tutor_email_verifications_expiry_check
    CHECK (expires_at > sent_at)
);
--> statement-breakpoint

ALTER TABLE public.tutor_email_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tutor_email_verifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.tutor_email_verifications TO service_role;
--> statement-breakpoint

ALTER TABLE public.tutor_profiles
  ADD CONSTRAINT tutor_profiles_mobile_phone_check
  CHECK (mobile_phone IS NULL OR mobile_phone ~ '^[+][1-9][0-9]{7,14}$') NOT VALID;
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
     AND NEW.mobile_phone IS NOT NULL
     AND NEW.mobile_phone ~ '^[+][1-9][0-9]{7,14}$'
     AND EXISTS (
       SELECT 1 FROM public.tutor_email_verifications AS verification
       WHERE verification.user_id = actor_id
         AND verification.verified_at IS NOT NULL
     )
     AND EXISTS (
       SELECT 1 FROM public.profiles AS p
       WHERE p.id = actor_id
         AND p.role = 'tutor'
         AND p.account_status = 'active'
     )
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only the designated administrator or the verified tutor submission flow may change application status';
END;
$$;
