ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.learner_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_skills ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_certificates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_availability ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_unavailable_dates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tutor_favorites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.demo_bookings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.regular_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.contact_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.contact_submissions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS profiles_own_read ON public.profiles;
--> statement-breakpoint
CREATE POLICY profiles_own_read ON public.profiles
FOR SELECT USING (
  public.is_active_profile()
  AND id = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS profiles_admin_read ON public.profiles;
--> statement-breakpoint
CREATE POLICY profiles_admin_read ON public.profiles
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS learner_profiles_own_access ON public.learner_profiles;
--> statement-breakpoint
CREATE POLICY learner_profiles_own_access ON public.learner_profiles
FOR ALL USING (
  public.is_learner()
  AND "userId" = auth.uid()
) WITH CHECK (
  public.is_learner()
  AND "userId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS learner_profiles_admin_read ON public.learner_profiles;
--> statement-breakpoint
CREATE POLICY learner_profiles_admin_read ON public.learner_profiles
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_profiles_owner_access ON public.tutor_profiles;
--> statement-breakpoint
CREATE POLICY tutor_profiles_owner_access ON public.tutor_profiles
FOR ALL USING (
  public.is_tutor()
  AND "userId" = auth.uid()
) WITH CHECK (
  public.is_tutor()
  AND "userId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_profiles_public_read ON public.tutor_profiles;
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_profiles_admin_read ON public.tutor_profiles;
--> statement-breakpoint
CREATE POLICY tutor_profiles_admin_read ON public.tutor_profiles
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_skills_owner_access ON public.tutor_skills;
--> statement-breakpoint
CREATE POLICY tutor_skills_owner_access ON public.tutor_skills
FOR ALL USING (
  public.is_tutor()
  AND "tutorId" = auth.uid()
) WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_certificates_owner_read ON public.tutor_certificates;
--> statement-breakpoint
CREATE POLICY tutor_certificates_owner_read ON public.tutor_certificates
FOR SELECT USING (
  public.is_tutor()
  AND "tutorId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_certificates_owner_insert ON public.tutor_certificates;
--> statement-breakpoint
CREATE POLICY tutor_certificates_owner_insert ON public.tutor_certificates
FOR INSERT WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
  AND "status" = 'pending'
  AND "rejectionReason" IS NULL
  AND "reviewedBy" IS NULL
  AND "reviewedAt" IS NULL
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_certificates_admin_read ON public.tutor_certificates;
--> statement-breakpoint
CREATE POLICY tutor_certificates_admin_read ON public.tutor_certificates
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.prevent_tutor_certificate_self_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  authorized_admin_id uuid;
  certificate_operation text;
BEGIN
  certificate_operation :=
    COALESCE(current_setting('vidyamitra.certificate_operation', true), '');

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW."reviewedBy" IS NOT DISTINCT FROM OLD."reviewedBy"
     AND NEW."reviewedAt" IS NOT DISTINCT FROM OLD."reviewedAt"
     AND NEW."rejectionReason" IS NOT DISTINCT FROM OLD."rejectionReason"
  THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    IF NOT public.is_designated_admin()
       OR NEW."reviewedBy" IS DISTINCT FROM auth.uid()
    THEN
      RAISE EXCEPTION 'Only the designated Admin may change certificate review metadata';
    END IF;
  ELSE
    authorized_admin_id :=
      NULLIF(current_setting('vidyamitra.authorized_admin_id', true), '')::uuid;

    IF authorized_admin_id IS NULL
       OR certificate_operation NOT IN ('review', 'correction')
    THEN
      RAISE EXCEPTION 'Explicit certificate Admin authorization is required';
    END IF;

    IF NEW."reviewedBy" IS DISTINCT FROM authorized_admin_id THEN
      RAISE EXCEPTION 'Certificate reviewer must match the authorized Admin';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.profiles AS p
      JOIN auth.users AS u ON u.id = p.id
      WHERE p.id = authorized_admin_id
        AND p.role = 'admin'
        AND p.account_status = 'active'
        AND lower(u.email) = 'vidyamitra071@gmail.com'
    ) THEN
      RAISE EXCEPTION 'Authorized reviewer is not the designated Admin';
    END IF;
  END IF;

  IF OLD.status IN ('approved', 'rejected')
  THEN
    IF auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'Normal review cannot modify terminal certificate records';
    END IF;

    IF certificate_operation IS DISTINCT FROM 'correction' THEN
      RAISE EXCEPTION 'Only explicit correction can modify terminal certificate records';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'pending'
       AND NEW.status NOT IN ('approved', 'rejected')
    THEN
      RAISE EXCEPTION 'Invalid certificate review transition';
    END IF;

    IF NEW.status = 'rejected'
       AND (NEW."rejectionReason" IS NULL OR btrim(NEW."rejectionReason") = '')
    THEN
      RAISE EXCEPTION 'A rejection reason is required';
    END IF;

    IF NEW.status = 'approved'
       AND NEW."rejectionReason" IS NOT NULL
    THEN
      RAISE EXCEPTION 'Approved certificates cannot have a rejection reason';
    END IF;
  END IF;

  IF NEW."reviewedBy" IS NULL OR NEW."reviewedAt" IS NULL THEN
    RAISE EXCEPTION 'Certificate review metadata is required';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS prevent_tutor_certificate_self_review ON public.tutor_certificates;
--> statement-breakpoint
CREATE TRIGGER prevent_tutor_certificate_self_review
BEFORE UPDATE ON public.tutor_certificates
FOR EACH ROW EXECUTE FUNCTION public.prevent_tutor_certificate_self_review();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.prevent_tutor_certificate_self_review() FROM PUBLIC;
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_availability_public_read ON public.tutor_availability;
--> statement-breakpoint
CREATE POLICY tutor_availability_public_read ON public.tutor_availability
FOR SELECT USING (
  EXISTS (
    SELECT 1
    FROM public.tutor_profiles AS tp
    JOIN public.profiles AS p ON p.id = tp."userId"
    WHERE tp."userId" = "tutorId"
      AND tp."profilePublished" = TRUE
      AND p.role = 'tutor'
      AND p.account_status = 'active'
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_availability_owner_access ON public.tutor_availability;
--> statement-breakpoint
CREATE POLICY tutor_availability_owner_access ON public.tutor_availability
FOR ALL USING (
  public.is_tutor()
  AND "tutorId" = auth.uid()
) WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_unavailable_owner_access ON public.tutor_unavailable_dates;
--> statement-breakpoint
CREATE POLICY tutor_unavailable_owner_access ON public.tutor_unavailable_dates
FOR ALL USING (
  public.is_tutor()
  AND "tutorId" = auth.uid()
) WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS tutor_favorites_learner_access ON public.tutor_favorites;
--> statement-breakpoint
CREATE POLICY tutor_favorites_learner_access ON public.tutor_favorites
FOR ALL USING (
  public.is_learner()
  AND "learnerId" = auth.uid()
) WITH CHECK (
  public.is_learner()
  AND "learnerId" = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.tutor_profiles AS tp
    JOIN public.profiles AS p ON p.id = tp."userId"
    WHERE tp."userId" = "tutorId"
      AND tp."profilePublished" = TRUE
      AND p.role = 'tutor'
      AND p.account_status = 'active'
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS demo_bookings_participant_read ON public.demo_bookings;
--> statement-breakpoint
CREATE POLICY demo_bookings_participant_read ON public.demo_bookings
FOR SELECT USING (
  public.is_active_profile()
  AND ("learnerId" = auth.uid() OR "tutorId" = auth.uid())
);
--> statement-breakpoint
DROP POLICY IF EXISTS demo_bookings_admin_read ON public.demo_bookings;
--> statement-breakpoint
CREATE POLICY demo_bookings_admin_read ON public.demo_bookings
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS demo_bookings_learner_insert ON public.demo_bookings;
--> statement-breakpoint
CREATE POLICY demo_bookings_learner_insert ON public.demo_bookings
FOR INSERT WITH CHECK (
  public.is_learner()
  AND "learnerId" = auth.uid()
  AND "status" = 'requested'
  AND "scheduledAt" IS NOT NULL
  AND "learnerDecisionAt" IS NULL
  AND "demoFee" >= 0
  AND EXISTS (
    SELECT 1
    FROM public.tutor_profiles AS tp
    JOIN public.profiles AS p ON p.id = tp."userId"
    WHERE tp."userId" = "tutorId"
      AND tp."profilePublished" = TRUE
      AND p.role = 'tutor'
      AND p.account_status = 'active'
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS demo_bookings_learner_update ON public.demo_bookings;
--> statement-breakpoint
CREATE POLICY demo_bookings_learner_update ON public.demo_bookings
FOR UPDATE USING (
  public.is_learner()
  AND "learnerId" = auth.uid()
) WITH CHECK (
  public.is_learner()
  AND "learnerId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS demo_bookings_tutor_update ON public.demo_bookings;
--> statement-breakpoint
CREATE POLICY demo_bookings_tutor_update ON public.demo_bookings
FOR UPDATE USING (
  public.is_tutor()
  AND "tutorId" = auth.uid()
) WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.prevent_invalid_demo_booking_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  authorized_actor_id uuid;
  caller_profile public.profiles%ROWTYPE;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW."learnerId" IS DISTINCT FROM OLD."learnerId"
     OR NEW."tutorId" IS DISTINCT FROM OLD."tutorId"
     OR NEW."scheduledAt" IS DISTINCT FROM OLD."scheduledAt"
     OR NEW."demoFee" IS DISTINCT FROM OLD."demoFee"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
  THEN
    RAISE EXCEPTION 'Demo booking identity, schedule and fee cannot be changed';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    authorized_actor_id := auth.uid();
  ELSE
    authorized_actor_id :=
      NULLIF(current_setting('vidyamitra.actor_id', true), '')::uuid;
  END IF;

  IF authorized_actor_id IS NULL THEN
    RAISE EXCEPTION 'An authorized application actor is required';
  END IF;

  SELECT * INTO caller_profile
  FROM public.profiles
  WHERE id = authorized_actor_id;

  IF caller_profile.account_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Inactive account';
  END IF;

  IF caller_profile.role = 'learner' AND OLD."learnerId" = authorized_actor_id THEN
    IF OLD.status = 'requested' AND NEW.status = 'cancelled' THEN
      IF NEW."learnerDecisionAt" IS DISTINCT FROM OLD."learnerDecisionAt" THEN
        RAISE EXCEPTION 'Learner decision timestamp is invalid';
      END IF;
    ELSIF OLD.status = 'confirmed' AND NEW.status = 'cancelled' THEN
      IF NEW."learnerDecisionAt" IS DISTINCT FROM OLD."learnerDecisionAt" THEN
        RAISE EXCEPTION 'Learner decision timestamp is invalid';
      END IF;
    ELSIF OLD.status = 'completed'
          AND NEW.status = 'continued'
          AND NEW."learnerDecisionAt" IS NOT NULL THEN
      NULL;
    ELSIF OLD.status = 'completed'
          AND NEW.status = 'not_continued'
          AND NEW."learnerDecisionAt" IS NOT NULL THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Invalid learner booking status transition';
    END IF;
  ELSIF caller_profile.role = 'tutor' AND OLD."tutorId" = authorized_actor_id THEN
    IF OLD.status = 'requested' AND NEW.status = 'confirmed' THEN
      NULL;
    ELSIF OLD.status = 'requested' AND NEW.status = 'cancelled' THEN
      NULL;
    ELSIF OLD.status = 'confirmed' AND NEW.status IN ('completed', 'cancelled') THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Invalid tutor booking status transition';
    END IF;
  ELSE
    RAISE EXCEPTION 'Caller is not an active booking participant';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS prevent_invalid_demo_booking_update ON public.demo_bookings;
--> statement-breakpoint
CREATE TRIGGER prevent_invalid_demo_booking_update
BEFORE UPDATE ON public.demo_bookings
FOR EACH ROW EXECUTE FUNCTION public.prevent_invalid_demo_booking_update();
--> statement-breakpoint
DROP POLICY IF EXISTS regular_sessions_participant_read ON public.regular_sessions;
--> statement-breakpoint
CREATE POLICY regular_sessions_participant_read ON public.regular_sessions
FOR SELECT USING (
  public.is_active_profile()
  AND EXISTS (
    SELECT 1
    FROM public.demo_bookings AS b
    WHERE b.id = "bookingId"
      AND b.status = 'continued'
      AND (b."learnerId" = auth.uid() OR b."tutorId" = auth.uid())
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS regular_sessions_participant_insert ON public.regular_sessions;
--> statement-breakpoint
CREATE POLICY regular_sessions_participant_insert ON public.regular_sessions
FOR INSERT WITH CHECK (
  public.is_active_profile()
  AND "status" = 'scheduled'
  AND "scheduledAt" > NOW()
  AND EXISTS (
    SELECT 1
    FROM public.demo_bookings AS b
    WHERE b.id = "bookingId"
      AND b.status = 'continued'
      AND (b."learnerId" = auth.uid() OR b."tutorId" = auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.id = auth.uid()
          AND p.account_status = 'active'
          AND p.role IN ('learner', 'tutor')
      )
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS regular_sessions_participant_update ON public.regular_sessions;
--> statement-breakpoint
CREATE POLICY regular_sessions_participant_update ON public.regular_sessions
FOR UPDATE USING (
  public.is_active_profile()
  AND EXISTS (
    SELECT 1
    FROM public.demo_bookings AS b
    WHERE b.id = "bookingId"
      AND b.status = 'continued'
      AND (b."learnerId" = auth.uid() OR b."tutorId" = auth.uid())
  )
) WITH CHECK (
  public.is_active_profile()
  AND EXISTS (
    SELECT 1
    FROM public.demo_bookings AS b
    WHERE b.id = "bookingId"
      AND b.status = 'continued'
      AND (b."learnerId" = auth.uid() OR b."tutorId" = auth.uid())
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS regular_sessions_admin_read ON public.regular_sessions;
--> statement-breakpoint
CREATE POLICY regular_sessions_admin_read ON public.regular_sessions
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.prevent_regular_session_invalid_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  authorized_actor_id uuid;
  booking record;
  caller_profile public.profiles%ROWTYPE;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW."bookingId" IS DISTINCT FROM OLD."bookingId"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
  THEN
    RAISE EXCEPTION 'Regular session id, bookingId and createdAt cannot be changed';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    authorized_actor_id := auth.uid();
  ELSE
    authorized_actor_id :=
      NULLIF(current_setting('vidyamitra.actor_id', true), '')::uuid;
  END IF;

  IF authorized_actor_id IS NULL THEN
    RAISE EXCEPTION 'An authorized application actor is required';
  END IF;

  SELECT b."learnerId", b."tutorId", b.status
  INTO booking
  FROM public.demo_bookings AS b
  WHERE b.id = NEW."bookingId";

  IF booking.status IS DISTINCT FROM 'continued'
     OR (
       booking."learnerId" <> authorized_actor_id
       AND booking."tutorId" <> authorized_actor_id
     )
  THEN
    RAISE EXCEPTION 'Caller is not an active participant';
  END IF;

  SELECT * INTO caller_profile
  FROM public.profiles
  WHERE id = authorized_actor_id;

  IF caller_profile.id IS NULL
     OR caller_profile.account_status IS DISTINCT FROM 'active'
     OR caller_profile.role NOT IN ('learner', 'tutor')
  THEN
    RAISE EXCEPTION 'Inactive or unauthorized account';
  END IF;

  IF OLD.status = 'scheduled'
     AND NEW.status = 'scheduled'
     AND NEW."scheduledAt" <= NOW()
  THEN
    RAISE EXCEPTION 'Scheduled regular sessions must remain in the future';
  END IF;

  IF OLD.status IN ('completed', 'cancelled') THEN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Terminal regular session status cannot change';
    END IF;
    IF NEW."scheduledAt" IS DISTINCT FROM OLD."scheduledAt" THEN
      RAISE EXCEPTION 'Terminal regular session time cannot change';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'scheduled'
     OR NEW.status NOT IN ('completed', 'cancelled')
  THEN
    RAISE EXCEPTION 'Invalid regular session status transition';
  END IF;

  IF NEW.status = 'completed'
     AND NOT (
       caller_profile.role = 'tutor'
       AND booking."tutorId" = authorized_actor_id
     )
  THEN
    RAISE EXCEPTION 'Only the tutor can complete a regular session';
  END IF;

  IF NEW.status = 'completed'
     AND NEW."scheduledAt" > NOW()
  THEN
    RAISE EXCEPTION 'A future regular session cannot be completed';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS regular_sessions_validate_update ON public.regular_sessions;
--> statement-breakpoint
CREATE TRIGGER regular_sessions_validate_update
BEFORE UPDATE ON public.regular_sessions
FOR EACH ROW EXECUTE FUNCTION public.prevent_regular_session_invalid_update();
--> statement-breakpoint
DROP POLICY IF EXISTS messages_participant_read ON public.messages;
--> statement-breakpoint
CREATE POLICY messages_participant_read ON public.messages
FOR SELECT USING (
  public.is_active_profile()
  AND ("senderId" = auth.uid() OR "recipientId" = auth.uid())
);
--> statement-breakpoint
DROP POLICY IF EXISTS messages_sender_insert ON public.messages;
--> statement-breakpoint
CREATE POLICY messages_sender_insert ON public.messages
FOR INSERT WITH CHECK (
  public.is_active_profile()
  AND "senderId" = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.demo_bookings AS b
    WHERE b.id = "bookingId"
      AND b.status IN ('confirmed', 'completed', 'continued', 'not_continued')
      AND (
        ("senderId" = b."learnerId" AND "recipientId" = b."tutorId")
        OR ("senderId" = b."tutorId" AND "recipientId" = b."learnerId")
      )
  )
);
--> statement-breakpoint
DROP POLICY IF EXISTS user_reports_owner_read ON public.user_reports;
--> statement-breakpoint
CREATE POLICY user_reports_owner_read ON public.user_reports
FOR SELECT USING (
  public.is_active_profile()
  AND "reporterId" = auth.uid()
);
--> statement-breakpoint
DROP POLICY IF EXISTS user_reports_owner_insert ON public.user_reports;
--> statement-breakpoint
CREATE POLICY user_reports_owner_insert ON public.user_reports
FOR INSERT WITH CHECK (
  public.is_active_profile()
  AND "reporterId" = auth.uid()
  AND "reporterId" <> "reportedUserId"
  AND "status" = 'pending'
);
--> statement-breakpoint
DROP POLICY IF EXISTS user_reports_admin_read ON public.user_reports;
--> statement-breakpoint
CREATE POLICY user_reports_admin_read ON public.user_reports
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS contact_settings_public_read ON public.contact_settings;
--> statement-breakpoint
CREATE POLICY contact_settings_public_read ON public.contact_settings
FOR SELECT USING (TRUE);
--> statement-breakpoint
DROP POLICY IF EXISTS contact_settings_admin_access ON public.contact_settings;
--> statement-breakpoint
CREATE POLICY contact_settings_admin_access ON public.contact_settings
FOR ALL USING (public.is_designated_admin())
WITH CHECK (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS contact_submissions_public_insert ON public.contact_submissions;
--> statement-breakpoint
CREATE POLICY contact_submissions_public_insert ON public.contact_submissions
FOR INSERT WITH CHECK (TRUE);
--> statement-breakpoint
DROP POLICY IF EXISTS contact_submissions_admin_read ON public.contact_submissions;
--> statement-breakpoint
CREATE POLICY contact_submissions_admin_read ON public.contact_submissions
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
DROP POLICY IF EXISTS admin_audit_log_admin_read ON public.admin_audit_log;
--> statement-breakpoint
CREATE POLICY admin_audit_log_admin_read ON public.admin_audit_log
FOR SELECT USING (public.is_designated_admin());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.check_tutor_skill_authorization()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  authorized_actor_id uuid;
  tutor_id uuid;
  tutor_profile record;
  designated_admin boolean;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    authorized_actor_id := auth.uid();
    designated_admin := public.is_designated_admin();
  ELSE
    authorized_actor_id :=
      NULLIF(current_setting('vidyamitra.actor_id', true), '')::uuid;
    designated_admin :=
      authorized_actor_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.profiles AS p
        JOIN auth.users AS u ON u.id = p.id
        WHERE p.id = authorized_actor_id
          AND p.role = 'admin'
          AND p.account_status = 'active'
          AND lower(u.email) = 'vidyamitra071@gmail.com'
      );
  END IF;

  IF authorized_actor_id IS NULL THEN
    RAISE EXCEPTION 'An authorized tutor actor is required';
  END IF;

  tutor_id := CASE
    WHEN TG_OP = 'DELETE' THEN OLD."tutorId"
    ELSE NEW."tutorId"
  END;

  SELECT p.id, p.role, p.account_status
  INTO tutor_profile
  FROM public.profiles AS p
  WHERE p.id = tutor_id;

  IF tutor_profile.id IS NULL
     OR tutor_profile.role IS DISTINCT FROM 'tutor'
     OR tutor_profile.account_status IS DISTINCT FROM 'active'
  THEN
    RAISE EXCEPTION 'The target tutor profile must be active';
  END IF;

  IF NOT designated_admin
     AND tutor_id IS DISTINCT FROM authorized_actor_id
  THEN
    RAISE EXCEPTION 'Tutors cannot modify another tutor''s skills';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD."tutorId" IS DISTINCT FROM NEW."tutorId"
  THEN
    RAISE EXCEPTION 'Tutor skill ownership cannot be changed';
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE')
     AND NEW.category = 'academic'
  THEN
    IF EXISTS (
      SELECT 1
      FROM public.tutor_profiles AS tp
      WHERE tp."userId" = NEW."tutorId"
        AND tp."profilePublished" = TRUE
    ) THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.tutor_certificates AS c
        WHERE c."tutorId" = NEW."tutorId"
          AND c.status = 'approved'
      ) THEN
        RAISE EXCEPTION 'Published academic profiles require an approved certificate';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS check_tutor_skill_authorization_insert ON public.tutor_skills;
--> statement-breakpoint
CREATE TRIGGER check_tutor_skill_authorization_insert
BEFORE INSERT ON public.tutor_skills
FOR EACH ROW
EXECUTE FUNCTION public.check_tutor_skill_authorization();
--> statement-breakpoint
DROP TRIGGER IF EXISTS check_tutor_skill_authorization_update ON public.tutor_skills;
--> statement-breakpoint
CREATE TRIGGER check_tutor_skill_authorization_update
BEFORE UPDATE ON public.tutor_skills
FOR EACH ROW
EXECUTE FUNCTION public.check_tutor_skill_authorization();
--> statement-breakpoint
DROP TRIGGER IF EXISTS check_tutor_skill_authorization_delete ON public.tutor_skills;
--> statement-breakpoint
CREATE TRIGGER check_tutor_skill_authorization_delete
BEFORE DELETE ON public.tutor_skills
FOR EACH ROW
EXECUTE FUNCTION public.check_tutor_skill_authorization();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.revalidate_published_tutor_after_skill_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  tutor_id uuid;
BEGIN
  tutor_id := CASE
    WHEN TG_OP = 'DELETE' THEN OLD."tutorId"
    ELSE NEW."tutorId"
  END;

  IF EXISTS (
    SELECT 1
    FROM public.tutor_skills AS s
    WHERE s."tutorId" = tutor_id
      AND s.category = 'academic'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.tutor_certificates AS c
      WHERE c."tutorId" = tutor_id
        AND c.status = 'approved'
    ) THEN
      UPDATE public.tutor_profiles
      SET "profilePublished" = FALSE,
          "updatedAt" = NOW()
      WHERE "userId" = tutor_id
        AND "profilePublished" = TRUE;
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS revalidate_published_tutor_after_skill_change
ON public.tutor_skills;
--> statement-breakpoint
CREATE TRIGGER revalidate_published_tutor_after_skill_change
AFTER INSERT OR UPDATE OR DELETE ON public.tutor_skills
FOR EACH ROW
EXECUTE FUNCTION public.revalidate_published_tutor_after_skill_change();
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
    authorized_actor_id :=
      NULLIF(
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

  IF EXISTS (
    SELECT 1
    FROM public.tutor_skills AS s
    WHERE s."tutorId" = NEW."userId"
      AND s.category = 'academic'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.tutor_certificates AS c
      WHERE c."tutorId" = NEW."userId"
        AND c.status = 'approved'
    ) THEN
      RAISE EXCEPTION 'An approved certificate is required for an academic tutor profile';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS prevent_unverified_tutor_publication ON public.tutor_profiles;
--> statement-breakpoint
CREATE TRIGGER prevent_unverified_tutor_publication
BEFORE INSERT OR UPDATE OF "profilePublished"
ON public.tutor_profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_unverified_tutor_publication();
--> statement-breakpoint
REVOKE ALL ON public.tutor_profiles FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tutor_profiles TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE VIEW public.public_tutor_profiles
WITH (security_invoker = false, security_barrier = true) AS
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
JOIN public.profiles AS p ON p.id = tp."userId"
WHERE tp."profilePublished" = TRUE
  AND p.role = 'tutor'
  AND p.account_status = 'active';
--> statement-breakpoint
REVOKE ALL ON public.public_tutor_profiles FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.public_tutor_profiles TO anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON TABLE
  public.profiles,
  public.learner_profiles,
  public.tutor_profiles,
  public.tutor_skills,
  public.tutor_certificates,
  public.tutor_availability,
  public.tutor_unavailable_dates,
  public.tutor_favorites,
  public.demo_bookings,
  public.regular_sessions,
  public.messages,
  public.user_reports,
  public.contact_settings,
  public.contact_submissions,
  public.admin_audit_log
FROM PUBLIC, anon;
--> statement-breakpoint
GRANT SELECT ON public.tutor_availability, public.contact_settings
TO anon;
--> statement-breakpoint
GRANT INSERT ON public.contact_submissions TO anon;
--> statement-breakpoint
REVOKE ALL ON TABLE
  public.profiles,
  public.learner_profiles,
  public.tutor_profiles,
  public.tutor_skills,
  public.tutor_certificates,
  public.tutor_availability,
  public.tutor_unavailable_dates,
  public.tutor_favorites,
  public.demo_bookings,
  public.regular_sessions,
  public.messages,
  public.user_reports,
  public.contact_settings,
  public.contact_submissions,
  public.admin_audit_log
FROM authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.learner_profiles,
  public.tutor_profiles,
  public.tutor_skills,
  public.tutor_certificates,
  public.tutor_availability,
  public.tutor_unavailable_dates,
  public.tutor_favorites,
  public.demo_bookings,
  public.regular_sessions,
  public.messages,
  public.user_reports,
  public.contact_settings,
  public.contact_submissions,
  public.admin_audit_log
TO authenticated;
--> statement-breakpoint
GRANT ALL ON TABLE
  public.profiles,
  public.learner_profiles,
  public.tutor_profiles,
  public.tutor_skills,
  public.tutor_certificates,
  public.tutor_availability,
  public.tutor_unavailable_dates,
  public.tutor_favorites,
  public.demo_bookings,
  public.regular_sessions,
  public.messages,
  public.user_reports,
  public.contact_settings,
  public.contact_submissions,
  public.admin_audit_log
TO service_role;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.prevent_invalid_demo_booking_update() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_regular_session_invalid_update() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_tutor_skill_authorization() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revalidate_published_tutor_after_skill_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_unverified_tutor_publication() FROM PUBLIC;
