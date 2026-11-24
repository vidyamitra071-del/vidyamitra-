ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK ("role" IN ('learner', 'tutor', 'admin'));
--> statement-breakpoint
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_status_check
  CHECK ("account_status" IN ('active', 'suspended', 'deactivated'));
--> statement-breakpoint
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_account_status_reason_check
  CHECK (
    ("account_status" = 'active' AND "account_status_reason" IS NULL)
    OR (
      "account_status" IN ('suspended', 'deactivated')
      AND "account_status_reason" IS NOT NULL
      AND btrim("account_status_reason") <> ''
    )
  );
--> statement-breakpoint
ALTER TABLE public.tutor_profiles
  ADD CONSTRAINT tutor_profiles_hourly_fee_check
  CHECK ("hourlyFee" IS NULL OR "hourlyFee" >= 0);
--> statement-breakpoint
ALTER TABLE public.tutor_profiles
  ADD CONSTRAINT tutor_profiles_demo_fee_check
  CHECK ("demoFee" IS NULL OR "demoFee" >= 0);
--> statement-breakpoint
ALTER TABLE public.tutor_skills
  ADD CONSTRAINT tutor_skills_category_check
  CHECK ("category" IN ('academic', 'programming', 'languages', 'communication', 'music', 'sports', 'arts', 'other'));
--> statement-breakpoint
ALTER TABLE public.tutor_certificates
  ADD CONSTRAINT tutor_certificates_status_check
  CHECK ("status" IN ('pending', 'approved', 'rejected'));
--> statement-breakpoint
ALTER TABLE public.tutor_certificates
  ADD CONSTRAINT tutor_certificates_size_check
  CHECK ("sizeBytes" > 0 AND "sizeBytes" <= 5242880);
--> statement-breakpoint
ALTER TABLE public.tutor_certificates
  ADD CONSTRAINT tutor_certificates_review_check
  CHECK (
    ("status" = 'pending'
      AND "rejectionReason" IS NULL
      AND "reviewedBy" IS NULL
      AND "reviewedAt" IS NULL)
    OR ("status" = 'approved'
      AND "rejectionReason" IS NULL
      AND "reviewedBy" IS NOT NULL
      AND "reviewedAt" IS NOT NULL)
    OR ("status" = 'rejected'
      AND "rejectionReason" IS NOT NULL
      AND btrim("rejectionReason") <> ''
      AND "reviewedBy" IS NOT NULL
      AND "reviewedAt" IS NOT NULL)
  );
--> statement-breakpoint
ALTER TABLE public.tutor_availability
  ADD CONSTRAINT tutor_availability_weekday_check
  CHECK ("weekday" BETWEEN 0 AND 6);
--> statement-breakpoint
ALTER TABLE public.tutor_availability
  ADD CONSTRAINT tutor_availability_time_check
  CHECK ("startTime" < "endTime");
--> statement-breakpoint
ALTER TABLE public.demo_bookings
  ADD CONSTRAINT demo_bookings_status_check
  CHECK ("status" IN ('requested', 'confirmed', 'completed', 'cancelled', 'continued', 'not_continued'));
--> statement-breakpoint
ALTER TABLE public.demo_bookings
  ADD CONSTRAINT demo_bookings_fee_check
  CHECK ("demoFee" >= 0);
--> statement-breakpoint
ALTER TABLE public.demo_bookings
  ADD CONSTRAINT demo_bookings_decision_check
  CHECK (
    ("status" IN ('continued', 'not_continued') AND "learnerDecisionAt" IS NOT NULL)
    OR ("status" NOT IN ('continued', 'not_continued') AND "learnerDecisionAt" IS NULL)
  );
--> statement-breakpoint
ALTER TABLE public.regular_sessions
  ADD CONSTRAINT regular_sessions_status_check
  CHECK ("status" IN ('scheduled', 'completed', 'cancelled'));
--> statement-breakpoint
ALTER TABLE public.user_reports
  ADD CONSTRAINT user_reports_category_check
  CHECK ("category" IN ('misleading_profile', 'suspicious_certificate', 'harassment', 'spam', 'fee_dispute', 'inappropriate_content', 'fraud', 'other'));
--> statement-breakpoint
ALTER TABLE public.user_reports
  ADD CONSTRAINT user_reports_status_check
  CHECK ("status" IN ('pending', 'under_review', 'resolved', 'rejected'));
