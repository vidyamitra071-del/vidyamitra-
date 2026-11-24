-- ============================================================
-- VidyaMitra Security Remediation
-- Migration 0005
--
-- Application database operations use the trusted Drizzle
-- PostgreSQL connection. Supabase service_role is restricted
-- to the operations required by the admin bootstrap process
-- and private Storage workflows.
-- ============================================================


-- ============================================================
-- 1. Correct tutor certificate INSERT policy
-- ============================================================

DROP POLICY IF EXISTS tutor_certificates_own_insert
ON public.tutor_certificates;
--> statement-breakpoint

DROP POLICY IF EXISTS tutor_certificates_owner_insert
ON public.tutor_certificates;
--> statement-breakpoint

CREATE POLICY tutor_certificates_owner_insert
ON public.tutor_certificates
FOR INSERT
WITH CHECK (
  public.is_tutor()
  AND "tutorId" = auth.uid()
  AND "status" = 'pending'
  AND "rejectionReason" IS NULL
  AND "reviewedBy" IS NULL
  AND "reviewedAt" IS NULL
);
--> statement-breakpoint


-- ============================================================
-- 2. Protect certificate INSERT operations
--
-- Supabase JWT identity is preferred when available.
-- Otherwise, the Next.js API supplies transaction-local actor
-- context after independently authenticating and authorizing
-- the tutor.
--
-- The custom GUC is NOT an independent identity proof.
-- ============================================================

CREATE OR REPLACE FUNCTION public.protect_tutor_certificate_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid;
BEGIN
  IF NEW."status" IS DISTINCT FROM 'pending'
     OR NEW."rejectionReason" IS NOT NULL
     OR NEW."reviewedBy" IS NOT NULL
     OR NEW."reviewedAt" IS NOT NULL
  THEN
    RAISE EXCEPTION
      'Certificates must be inserted pending and without review metadata';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    actor_id := auth.uid();
  ELSE
    actor_id := NULLIF(
      current_setting('vidyamitra.actor_id', true),
      ''
    )::uuid;
  END IF;

  IF actor_id IS NULL OR actor_id <> NEW."tutorId" THEN
    RAISE EXCEPTION
      'Only the authenticated tutor owner can insert a certificate';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = actor_id
      AND p.id = NEW."tutorId"
      AND p.role = 'tutor'
      AND p.account_status = 'active'
  ) THEN
    RAISE EXCEPTION
      'Only the active tutor owner can insert a certificate';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS protect_tutor_certificate_insert
ON public.tutor_certificates;
--> statement-breakpoint

CREATE TRIGGER protect_tutor_certificate_insert
BEFORE INSERT ON public.tutor_certificates
FOR EACH ROW
EXECUTE FUNCTION public.protect_tutor_certificate_insert();
--> statement-breakpoint


-- ============================================================
-- 3. Prevent direct public contact submissions
--
-- Contact submissions must go through the Next.js server API.
-- ============================================================

DROP POLICY IF EXISTS contact_submissions_public_insert
ON public.contact_submissions;
--> statement-breakpoint

REVOKE INSERT ON TABLE public.contact_submissions
FROM PUBLIC, anon, authenticated;
--> statement-breakpoint


-- ============================================================
-- 4. Restrict direct application-table access
--
-- Drizzle uses the trusted PostgreSQL connection.
-- Supabase service_role is not used for application-table CRUD
-- except the explicitly restricted admin bootstrap operations.
-- ============================================================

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
FROM PUBLIC, anon, authenticated;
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
FROM service_role;
--> statement-breakpoint


-- ============================================================
-- 5. Grant only the profile columns required by admin bootstrap
--
-- Bootstrap operations:
-- SELECT: id, email, role
-- UPDATE: role, account_status, account_status_reason
-- ============================================================

GRANT SELECT ("id", "email", "role")
ON TABLE public.profiles
TO service_role;
--> statement-breakpoint

GRANT UPDATE (
  "role",
  "account_status",
  "account_status_reason"
)
ON TABLE public.profiles
TO service_role;
--> statement-breakpoint


-- ============================================================
-- 6. Recreate the restricted public tutor profile view
--
-- Exposes only explicitly selected public profile fields.
-- Existing view ownership is preserved by CREATE OR REPLACE.
-- ============================================================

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
  AND p.role = 'tutor'
  AND p.account_status = 'active';
--> statement-breakpoint

REVOKE ALL ON public.public_tutor_profiles
FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

GRANT SELECT ON public.public_tutor_profiles
TO anon, authenticated;
--> statement-breakpoint


-- ============================================================
-- 7. Restrict default privileges for future application objects
--
-- These restrictions apply to future objects created by the
-- postgres role in the public schema.
--
-- Supabase-managed supabase_admin defaults are intentionally
-- left unchanged.
-- ============================================================

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON TABLES FROM service_role;
--> statement-breakpoint

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON SEQUENCES FROM service_role;
--> statement-breakpoint

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM service_role;
