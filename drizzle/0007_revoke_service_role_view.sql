
-- ============================================================
-- VidyaMitra Least-Privilege Correction
-- Migration 0007
--
-- service_role must not have direct access to the public
-- tutor view. Public profile reads use anon/authenticated.
-- ============================================================

REVOKE ALL PRIVILEGES
ON TABLE public.public_tutor_profiles
FROM service_role;
