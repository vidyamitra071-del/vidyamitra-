# Authentication and tutor verification configuration

## Supabase Auth

Apply these settings separately to each Supabase project used by the app:

1. Keep the Email provider enabled and turn **Confirm email** off. With confirmation disabled, Supabase returns a session from email/password signup, so the app can route the user immediately and send the welcome email. The app deliberately reports a configuration error instead of showing an email-confirmation-pending screen if Supabase still returns no session.
2. Tutor onboarding does not use Supabase Phone Auth or send SMS OTPs. Tutors must enter a mobile number for their profile, but that number is not verified by OTP.
3. Tutor email verification codes are sent by the server through Resend. Codes expire after five minutes; the app enforces a 60-second per-tutor resend cooldown and a maximum of five attempts. The OTP is stored only as a keyed hash, using the server-only `CONTACT_HASH_SECRET`.

Learner signup and login continue to use Supabase email/password authentication without mandatory email confirmation. Tutor email verification is an onboarding step only; it does not change the learner workflow or Auth credentials. OTP values are sent only by the server and are never returned to the browser or logged.

## Environment safety

In this workspace, `.env.local` points to the production Supabase project. Do not run `npm run dev`, `npm run build`, `npm run start`, or Drizzle commands directly; those commands can load `.env.local` and target production.

Use `npm run staging:dev` for development and `npm run staging:validate` to check the staging configuration. The staging runner loads `.env.staging.local` with override enabled and validates the Supabase project reference, database endpoint, and JWT roles before starting Next.js. The required staging project reference is `gaiivbotrzpylgbxzdhi`. Next.js may still print `.env.local` in its environment-file summary; the staging values are already present in the process environment and take precedence.

Use only the guarded `npm run staging:migrate -- --confirm` flow for staging migrations, after setting `STAGING_MIGRATIONS_APPROVED=true` and reviewing the migration. Never use `drizzle-kit` directly in this workspace. `npm run staging:preflight` is read-only.

## Welcome email provider

The app sends welcome messages and tutor verification codes through Resend from server-only API routes. Create a Resend API key, verify the sender domain, and set these variables in the server environment. The OTP hash key uses the already-required server-only `CONTACT_HASH_SECRET`; no new secret is needed:

- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (for example, `VidyaMitra <welcome@your-verified-domain.example>`)

Set these variables in the appropriate server environment. In this workspace, staging values belong in `.env.staging.local`; do not copy production credentials into client code. Never prefix these variables with `NEXT_PUBLIC_` or put their values in client code. Email delivery is idempotent per account; a provider failure is recorded and does not undo account creation or prevent sign-in.

## Database

Staging migration history is currently applied through `0015_tutor_email_otp.sql`; the welcome-email delivery ledger and tutor email verification schema are already present there. Verify this with `npm run staging:preflight` before deploying. Do not apply a migration as part of ordinary development startup.
