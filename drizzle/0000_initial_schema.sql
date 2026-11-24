CREATE TABLE "admin_audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"actorId" uuid NOT NULL,
	"action" text NOT NULL,
	"targetType" text NOT NULL,
	"targetId" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"contactEmail" text,
	"phone" text,
	"whatsapp" text,
	"address" text,
	"emailEnabled" boolean DEFAULT false NOT NULL,
	"phoneEnabled" boolean DEFAULT false NOT NULL,
	"whatsappEnabled" boolean DEFAULT false NOT NULL,
	"addressEnabled" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contact_submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"fullName" text NOT NULL,
	"email" text NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"ipHash" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"learnerId" uuid NOT NULL,
	"tutorId" uuid NOT NULL,
	"scheduledAt" timestamp with time zone,
	"demoFee" numeric(10, 2) NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"learnerDecisionAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learner_profiles" (
	"userId" uuid PRIMARY KEY NOT NULL,
	"city" text,
	"learningGoals" text,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"preferredMode" text DEFAULT 'online' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"bookingId" text NOT NULL,
	"senderId" uuid NOT NULL,
	"recipientId" uuid NOT NULL,
	"body" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"readAt" timestamp
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"role" text DEFAULT 'learner' NOT NULL,
	"account_status" text DEFAULT 'active' NOT NULL,
	"account_status_reason" text,
	CONSTRAINT "profiles_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "regular_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"bookingId" text NOT NULL,
	"scheduledAt" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutor_availability" (
	"id" text PRIMARY KEY NOT NULL,
	"tutorId" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"startTime" time NOT NULL,
	"endTime" time NOT NULL,
	CONSTRAINT "tutor_availability_tutorId_weekday_startTime_endTime_unique" UNIQUE("tutorId","weekday","startTime","endTime")
);
--> statement-breakpoint
CREATE TABLE "tutor_certificates" (
	"id" text PRIMARY KEY NOT NULL,
	"tutorId" uuid NOT NULL,
	"pathname" text NOT NULL,
	"fileName" text NOT NULL,
	"contentType" text NOT NULL,
	"sizeBytes" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"rejectionReason" text,
	"reviewedBy" uuid,
	"submittedAt" timestamp DEFAULT now() NOT NULL,
	"reviewedAt" timestamp,
	CONSTRAINT "tutor_certificates_pathname_unique" UNIQUE("pathname")
);
--> statement-breakpoint
CREATE TABLE "tutor_favorites" (
	"id" text PRIMARY KEY NOT NULL,
	"learnerId" uuid NOT NULL,
	"tutorId" uuid NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_favorites_learnerId_tutorId_unique" UNIQUE("learnerId","tutorId")
);
--> statement-breakpoint
CREATE TABLE "tutor_profiles" (
	"userId" uuid PRIMARY KEY NOT NULL,
	"headline" text,
	"bio" text,
	"city" text,
	"yearsExperience" integer DEFAULT 0 NOT NULL,
	"hourlyFee" numeric(10, 2),
	"demoFee" numeric(10, 2),
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"profilePublished" boolean DEFAULT false NOT NULL,
	"shareContact" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutor_skills" (
	"id" text PRIMARY KEY NOT NULL,
	"tutorId" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tutor_unavailable_dates" (
	"id" text PRIMARY KEY NOT NULL,
	"tutorId" uuid NOT NULL,
	"date" date NOT NULL,
	"reason" text,
	CONSTRAINT "tutor_unavailable_dates_tutorId_date_unique" UNIQUE("tutorId","date")
);
--> statement-breakpoint
CREATE TABLE "user_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"reporterId" uuid NOT NULL,
	"reportedUserId" uuid NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"evidencePath" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"adminNotes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_audit_log" ADD CONSTRAINT "admin_audit_log_actorId_profiles_id_fk" FOREIGN KEY ("actorId") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_learnerId_profiles_id_fk" FOREIGN KEY ("learnerId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_bookings" ADD CONSTRAINT "demo_bookings_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_profiles" ADD CONSTRAINT "learner_profiles_userId_profiles_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_bookingId_demo_bookings_id_fk" FOREIGN KEY ("bookingId") REFERENCES "public"."demo_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_senderId_profiles_id_fk" FOREIGN KEY ("senderId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_recipientId_profiles_id_fk" FOREIGN KEY ("recipientId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regular_sessions" ADD CONSTRAINT "regular_sessions_bookingId_demo_bookings_id_fk" FOREIGN KEY ("bookingId") REFERENCES "public"."demo_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_availability" ADD CONSTRAINT "tutor_availability_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_certificates" ADD CONSTRAINT "tutor_certificates_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_certificates" ADD CONSTRAINT "tutor_certificates_reviewedBy_profiles_id_fk" FOREIGN KEY ("reviewedBy") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_favorites" ADD CONSTRAINT "tutor_favorites_learnerId_profiles_id_fk" FOREIGN KEY ("learnerId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_favorites" ADD CONSTRAINT "tutor_favorites_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_profiles" ADD CONSTRAINT "tutor_profiles_userId_profiles_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_skills" ADD CONSTRAINT "tutor_skills_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tutor_unavailable_dates" ADD CONSTRAINT "tutor_unavailable_dates_tutorId_profiles_id_fk" FOREIGN KEY ("tutorId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_reports" ADD CONSTRAINT "user_reports_reporterId_profiles_id_fk" FOREIGN KEY ("reporterId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_reports" ADD CONSTRAINT "user_reports_reportedUserId_profiles_id_fk" FOREIGN KEY ("reportedUserId") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "demo_bookings_learner_idx" ON "demo_bookings" USING btree ("learnerId","createdAt");--> statement-breakpoint
CREATE INDEX "demo_bookings_tutor_idx" ON "demo_bookings" USING btree ("tutorId","createdAt");--> statement-breakpoint
CREATE INDEX "messages_booking_idx" ON "messages" USING btree ("bookingId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_single_admin" ON "profiles" USING btree ("role") WHERE "profiles"."role" = 'admin';--> statement-breakpoint
CREATE UNIQUE INDEX "regular_sessions_booking_time_unique" ON "regular_sessions" USING btree ("bookingId","scheduledAt");--> statement-breakpoint
CREATE INDEX "tutor_certificates_status_idx" ON "tutor_certificates" USING btree ("status","submittedAt");--> statement-breakpoint
CREATE INDEX "tutor_skills_name_idx" ON "tutor_skills" USING btree ("name");--> statement-breakpoint
CREATE INDEX "user_reports_status_idx" ON "user_reports" USING btree ("status","createdAt");