CREATE TABLE "welcome_email_deliveries" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "welcome_email_deliveries_status_check" CHECK ("welcome_email_deliveries"."status" IN ('sending', 'sent', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "mobile_otp_phone" text;--> statement-breakpoint
ALTER TABLE "welcome_email_deliveries" ADD CONSTRAINT "welcome_email_deliveries_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_mobile_otp_phone_check" CHECK ("tutor_profiles"."mobile_otp_phone" IS NULL OR "tutor_profiles"."mobile_otp_phone" ~ '^[+][1-9][0-9]{7,14}$');
--> statement-breakpoint
ALTER TABLE public.welcome_email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.welcome_email_deliveries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.welcome_email_deliveries TO service_role;