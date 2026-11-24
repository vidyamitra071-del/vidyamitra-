ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status_reason TEXT;

CREATE TABLE IF NOT EXISTS public.regular_sessions (
  id TEXT PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES public.demo_bookings(id) ON DELETE CASCADE,
  "scheduledAt" TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS regular_sessions_booking_time_unique
  ON public.regular_sessions("bookingId", "scheduledAt");

ALTER TABLE public.regular_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS regular_sessions_participant_read ON public.regular_sessions;
CREATE POLICY regular_sessions_participant_read ON public.regular_sessions
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.demo_bookings AS booking
      WHERE booking.id = "bookingId"
        AND booking.status = 'continued'
        AND (booking."learnerId" = auth.uid() OR booking."tutorId" = auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = auth.uid()
        AND profile.account_status = 'active'
        AND profile.role IN ('learner', 'tutor', 'admin')
    )
  );

DROP POLICY IF EXISTS regular_sessions_participant_insert ON public.regular_sessions;
CREATE POLICY regular_sessions_participant_insert ON public.regular_sessions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.demo_bookings AS booking
      WHERE booking.id = "bookingId"
        AND booking.status = 'continued'
        AND (booking."learnerId" = auth.uid() OR booking."tutorId" = auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = auth.uid()
        AND profile.account_status = 'active'
        AND profile.role IN ('learner', 'tutor')
    )
  );

DROP POLICY IF EXISTS regular_sessions_participant_update ON public.regular_sessions;
CREATE POLICY regular_sessions_participant_update ON public.regular_sessions
  FOR UPDATE USING (
    EXISTS (
      SELECT 1
      FROM public.demo_bookings AS booking
      WHERE booking.id = "bookingId"
        AND booking.status = 'continued'
        AND (booking."learnerId" = auth.uid() OR booking."tutorId" = auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = auth.uid()
        AND profile.account_status = 'active'
        AND profile.role IN ('learner', 'tutor')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.demo_bookings AS booking
      WHERE booking.id = "bookingId"
        AND booking.status = 'continued'
        AND (booking."learnerId" = auth.uid() OR booking."tutorId" = auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = auth.uid()
        AND profile.account_status = 'active'
        AND profile.role IN ('learner', 'tutor')
    )
  );
