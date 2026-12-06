ALTER TABLE "tutor_profiles" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD COLUMN "contact_whatsapp" text;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_contact_phone_check" CHECK ("tutor_profiles"."contact_phone" IS NULL OR "tutor_profiles"."contact_phone" ~ '^[+][1-9][0-9]{7,14}$');--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_contact_whatsapp_check" CHECK ("tutor_profiles"."contact_whatsapp" IS NULL OR "tutor_profiles"."contact_whatsapp" ~ '^[+][1-9][0-9]{7,14}$');