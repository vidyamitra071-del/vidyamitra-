
-- ============================================================
-- VidyaMitra Certificate Size Limit
-- Migration 0006
-- ============================================================

-- Reduce tutor certificate database limit from 5 MB to 4 MB.

ALTER TABLE public.tutor_certificates
  DROP CONSTRAINT IF EXISTS tutor_certificates_size_check;
--> statement-breakpoint

ALTER TABLE public.tutor_certificates
  ADD CONSTRAINT tutor_certificates_size_check
  CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 4194304);
--> statement-breakpoint

-- Ensure the certificates bucket exists.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'certificates'
  ) THEN
    RAISE EXCEPTION 'The certificates Storage bucket does not exist.';
  END IF;
END
$$;
--> statement-breakpoint

-- Reduce only the certificates bucket limit.
-- Report evidence remains at 5 MB.

UPDATE storage.buckets
SET file_size_limit = 4194304
WHERE id = 'certificates';
