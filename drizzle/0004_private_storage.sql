INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('certificates', 'certificates', FALSE, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png']),
  ('report-evidence', 'report-evidence', FALSE, 5242880, ARRAY['application/pdf', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = FALSE,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
--> statement-breakpoint
DROP POLICY IF EXISTS certificates_owner_read ON storage.objects;
--> statement-breakpoint
CREATE POLICY certificates_owner_read ON storage.objects
FOR SELECT USING (
  bucket_id = 'certificates'
  AND public.is_tutor()
  AND auth.uid()::text = (storage.foldername(name))[1]
);
--> statement-breakpoint
DROP POLICY IF EXISTS certificates_owner_upload ON storage.objects;
--> statement-breakpoint
CREATE POLICY certificates_owner_upload ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'certificates'
  AND public.is_tutor()
  AND auth.uid()::text = (storage.foldername(name))[1]
);
--> statement-breakpoint
DROP POLICY IF EXISTS certificates_admin_read ON storage.objects;
--> statement-breakpoint
CREATE POLICY certificates_admin_read ON storage.objects
FOR SELECT USING (
  bucket_id = 'certificates'
  AND public.is_designated_admin()
);
--> statement-breakpoint
DROP POLICY IF EXISTS report_evidence_owner_upload ON storage.objects;
--> statement-breakpoint
CREATE POLICY report_evidence_owner_upload ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'report-evidence'
  AND public.is_active_profile()
  AND auth.uid()::text = (storage.foldername(name))[1]
);
--> statement-breakpoint
DROP POLICY IF EXISTS report_evidence_admin_read ON storage.objects;
--> statement-breakpoint
CREATE POLICY report_evidence_admin_read ON storage.objects
FOR SELECT USING (
  bucket_id = 'report-evidence'
  AND public.is_designated_admin()
);
