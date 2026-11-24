-- Run against the new Supabase project before starting the application.
-- Existing Better Auth data is intentionally not discarded or migrated here.
DO $$
BEGIN
  IF to_regclass('public."user"') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public."user" LIMIT 1) THEN
    RAISE EXCEPTION 'Legacy Better Auth users exist; migrate users and related data before applying this migration.';
  END IF;
  IF to_regclass('public."session"') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public."session" LIMIT 1) THEN
    RAISE EXCEPTION 'Legacy Better Auth sessions exist; back up or remove them before applying this migration.';
  END IF;
  IF to_regclass('public."account"') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public."account" LIMIT 1) THEN
    RAISE EXCEPTION 'Legacy Better Auth accounts exist; back up or remove them before applying this migration.';
  END IF;
  IF to_regclass('public."verification"') IS NOT NULL
     AND EXISTS (SELECT 1 FROM public."verification" LIMIT 1) THEN
    RAISE EXCEPTION 'Legacy Better Auth verification records exist; back up or remove them before applying this migration.';
  END IF;
END $$;

DROP TABLE IF EXISTS public."session";
DROP TABLE IF EXISTS public."account";
DROP TABLE IF EXISTS public."verification";
DROP TABLE IF EXISTS public."user";

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'learner' CHECK (role IN ('learner', 'tutor', 'admin')),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended', 'deactivated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS profiles_single_admin ON public.profiles(role) WHERE role = 'admin';

CREATE TABLE IF NOT EXISTS public.learner_profiles (
  "userId" UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  city TEXT,
  "learningGoals" TEXT,
  interests TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  "preferredMode" TEXT NOT NULL DEFAULT 'online',
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tutor_profiles (
  "userId" UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  headline TEXT,
  bio TEXT,
  city TEXT,
  "yearsExperience" INTEGER NOT NULL DEFAULT 0,
  "hourlyFee" NUMERIC(10, 2),
  "demoFee" NUMERIC(10, 2),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  "profilePublished" BOOLEAN NOT NULL DEFAULT FALSE,
  "shareContact" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tutor_skills (
  id TEXT PRIMARY KEY,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('academic', 'programming', 'languages', 'communication', 'music', 'sports', 'arts', 'other')),
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tutor_skills_name_idx ON public.tutor_skills(name);

CREATE TABLE IF NOT EXISTS public.tutor_certificates (
  id TEXT PRIMARY KEY,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pathname TEXT NOT NULL UNIQUE,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  "rejectionReason" TEXT,
  "reviewedBy" UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  "submittedAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "reviewedAt" TIMESTAMP
);
CREATE INDEX IF NOT EXISTS tutor_certificates_status_idx ON public.tutor_certificates(status, "submittedAt");

CREATE TABLE IF NOT EXISTS public.tutor_availability (
  id TEXT PRIMARY KEY,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL,
  "startTime" TIME NOT NULL,
  "endTime" TIME NOT NULL,
  UNIQUE ("tutorId", weekday, "startTime", "endTime")
);

CREATE TABLE IF NOT EXISTS public.tutor_unavailable_dates (
  id TEXT PRIMARY KEY,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  reason TEXT,
  UNIQUE ("tutorId", date)
);

CREATE TABLE IF NOT EXISTS public.tutor_favorites (
  id TEXT PRIMARY KEY,
  "learnerId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE ("learnerId", "tutorId")
);

CREATE TABLE IF NOT EXISTS public.demo_bookings (
  id TEXT PRIMARY KEY,
  "learnerId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "tutorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "scheduledAt" TIMESTAMPTZ,
  "demoFee" NUMERIC(10, 2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested',
  "learnerDecisionAt" TIMESTAMP,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS demo_bookings_learner_idx ON public.demo_bookings("learnerId", "createdAt");
CREATE INDEX IF NOT EXISTS demo_bookings_tutor_idx ON public.demo_bookings("tutorId", "createdAt");

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES public.demo_bookings(id) ON DELETE CASCADE,
  "senderId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "recipientId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "readAt" TIMESTAMP
);
CREATE INDEX IF NOT EXISTS messages_booking_idx ON public.messages("bookingId", "createdAt");

CREATE TABLE IF NOT EXISTS public.user_reports (
  id TEXT PRIMARY KEY,
  "reporterId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "reportedUserId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  "evidencePath" TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  "adminNotes" TEXT,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_reports_status_idx ON public.user_reports(status, "createdAt");

CREATE TABLE IF NOT EXISTS public.contact_settings (
  singleton BOOLEAN PRIMARY KEY NOT NULL DEFAULT TRUE,
  "contactEmail" TEXT,
  phone TEXT,
  whatsapp TEXT,
  address TEXT,
  "emailEnabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "phoneEnabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "whatsappEnabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "addressEnabled" BOOLEAN NOT NULL DEFAULT FALSE,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.contact_submissions (
  id TEXT PRIMARY KEY,
  "fullName" TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  "ipHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id TEXT PRIMARY KEY,
  "actorId" UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assigned_role TEXT;
BEGIN
  assigned_role := CASE
    WHEN NEW.raw_user_meta_data ->> 'role' = 'tutor' THEN 'tutor'
    ELSE 'learner'
  END;

  INSERT INTO public.profiles (id, name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(NEW.raw_user_meta_data ->> 'name', ''), 'User'),
    NEW.email,
    assigned_role
  )
  ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name, email = EXCLUDED.email, updated_at = NOW();

  IF assigned_role = 'tutor' THEN
    INSERT INTO public.tutor_profiles ("userId") VALUES (NEW.id) ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.learner_profiles ("userId") VALUES (NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

INSERT INTO public.profiles (id, name, email, role)
SELECT
  id,
  COALESCE(NULLIF(raw_user_meta_data ->> 'name', ''), 'User'),
  email,
  CASE WHEN raw_user_meta_data ->> 'role' = 'tutor' THEN 'tutor' ELSE 'learner' END
FROM auth.users
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.tutor_profiles ("userId")
SELECT id FROM public.profiles WHERE role = 'tutor'
ON CONFLICT DO NOTHING;
INSERT INTO public.learner_profiles ("userId")
SELECT id FROM public.profiles WHERE role = 'learner'
ON CONFLICT DO NOTHING;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_unavailable_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_own_access ON public.profiles;
DROP POLICY IF EXISTS profiles_own_read ON public.profiles;
CREATE POLICY profiles_own_read ON public.profiles
  FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS learner_profiles_own_access ON public.learner_profiles;
CREATE POLICY learner_profiles_own_access ON public.learner_profiles
  FOR ALL USING (auth.uid() = "userId") WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS tutor_profiles_own_access ON public.tutor_profiles;
CREATE POLICY tutor_profiles_own_access ON public.tutor_profiles
  FOR ALL USING (auth.uid() = "userId") WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS tutor_profiles_public_read ON public.tutor_profiles;
CREATE POLICY tutor_profiles_public_read ON public.tutor_profiles
  FOR SELECT USING ("profilePublished" = TRUE);
DROP POLICY IF EXISTS tutor_skills_public_read ON public.tutor_skills;
CREATE POLICY tutor_skills_public_read ON public.tutor_skills
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.tutor_profiles
    WHERE public.tutor_profiles."userId" = "tutorId"
      AND public.tutor_profiles."profilePublished" = TRUE
  ));
DROP POLICY IF EXISTS tutor_certificates_own_access ON public.tutor_certificates;
DROP POLICY IF EXISTS tutor_certificates_own_read ON public.tutor_certificates;
CREATE POLICY tutor_certificates_own_read ON public.tutor_certificates
  FOR SELECT USING (auth.uid() = "tutorId");
DROP POLICY IF EXISTS tutor_certificates_own_insert ON public.tutor_certificates;
CREATE POLICY tutor_certificates_own_insert ON public.tutor_certificates
  FOR INSERT WITH CHECK (auth.uid() = "tutorId");
DROP POLICY IF EXISTS tutor_availability_public_read ON public.tutor_availability;
CREATE POLICY tutor_availability_public_read ON public.tutor_availability
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.tutor_profiles
    WHERE public.tutor_profiles."userId" = "tutorId"
      AND public.tutor_profiles."profilePublished" = TRUE
  ));
DROP POLICY IF EXISTS tutor_availability_own_access ON public.tutor_availability;
CREATE POLICY tutor_availability_own_access ON public.tutor_availability
  FOR ALL USING (auth.uid() = "tutorId") WITH CHECK (auth.uid() = "tutorId");
DROP POLICY IF EXISTS tutor_unavailable_dates_own_access ON public.tutor_unavailable_dates;
CREATE POLICY tutor_unavailable_dates_own_access ON public.tutor_unavailable_dates
  FOR ALL USING (auth.uid() = "tutorId") WITH CHECK (auth.uid() = "tutorId");
DROP POLICY IF EXISTS tutor_favorites_own_access ON public.tutor_favorites;
CREATE POLICY tutor_favorites_own_access ON public.tutor_favorites
  FOR ALL USING (auth.uid() = "learnerId") WITH CHECK (auth.uid() = "learnerId");
DROP POLICY IF EXISTS demo_bookings_participant_access ON public.demo_bookings;
DROP POLICY IF EXISTS demo_bookings_participant_read ON public.demo_bookings;
CREATE POLICY demo_bookings_participant_read ON public.demo_bookings
  FOR SELECT USING (auth.uid() = "learnerId" OR auth.uid() = "tutorId");
DROP POLICY IF EXISTS demo_bookings_learner_insert ON public.demo_bookings;
CREATE POLICY demo_bookings_learner_insert ON public.demo_bookings
  FOR INSERT WITH CHECK (auth.uid() = "learnerId");
DROP POLICY IF EXISTS messages_participant_access ON public.messages;
DROP POLICY IF EXISTS messages_participant_read ON public.messages;
CREATE POLICY messages_participant_read ON public.messages
  FOR SELECT USING (auth.uid() = "senderId" OR auth.uid() = "recipientId");
DROP POLICY IF EXISTS messages_sender_insert ON public.messages;
CREATE POLICY messages_sender_insert ON public.messages
  FOR INSERT WITH CHECK (
    auth.uid() = "senderId"
    AND EXISTS (
      SELECT 1
      FROM public.demo_bookings
      WHERE public.demo_bookings.id = "bookingId"
        AND (
          (public.demo_bookings."learnerId" = auth.uid() AND public.demo_bookings."tutorId" = "recipientId")
          OR
          (public.demo_bookings."tutorId" = auth.uid() AND public.demo_bookings."learnerId" = "recipientId")
        )
    )
  );
DROP POLICY IF EXISTS user_reports_own_access ON public.user_reports;
CREATE POLICY user_reports_own_access ON public.user_reports
  FOR SELECT USING (auth.uid() = "reporterId");
DROP POLICY IF EXISTS user_reports_own_insert ON public.user_reports;
CREATE POLICY user_reports_own_insert ON public.user_reports
  FOR INSERT WITH CHECK (auth.uid() = "reporterId");
DROP POLICY IF EXISTS contact_settings_public_read ON public.contact_settings;
CREATE POLICY contact_settings_public_read ON public.contact_settings
  FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS contact_submissions_public_insert ON public.contact_submissions;
CREATE POLICY contact_submissions_public_insert ON public.contact_submissions
  FOR INSERT WITH CHECK (TRUE);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('certificates', 'certificates', FALSE, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png']),
  ('report-evidence', 'report-evidence', FALSE, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS certificates_owner_read ON storage.objects;
CREATE POLICY certificates_owner_read ON storage.objects
  FOR SELECT USING (
    bucket_id = 'certificates' AND auth.uid()::TEXT = (storage.foldername(name))[1]
  );
DROP POLICY IF EXISTS certificates_owner_upload ON storage.objects;
CREATE POLICY certificates_owner_upload ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'certificates' AND auth.uid()::TEXT = (storage.foldername(name))[1]
  );
