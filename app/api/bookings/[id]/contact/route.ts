import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, profiles, tutorProfiles } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const learner = await requestHasRole(request, 'learner')
  if (!learner) {
    return NextResponse.json({ error: 'Sign in with a learner account to access tutor contact details.' }, { status: 401 })
  }

  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid booking ID.' }, { status: 400 })
  }

  const [booking] = await db.select({
    learnerId: demoBookings.learnerId,
    status: demoBookings.status,
    tutorAccountStatus: profiles.accountStatus,
    tutorRole: profiles.role,
    verificationStatus: tutorProfiles.verificationStatus,
    shareContact: tutorProfiles.shareContact,
    phone: sql<string | null>`COALESCE(${tutorProfiles.contactPhone}, ${tutorProfiles.mobilePhone})`,
    whatsapp: tutorProfiles.contactWhatsapp,
  }).from(demoBookings)
    .innerJoin(tutorProfiles, eq(tutorProfiles.userId, demoBookings.tutorId))
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(and(eq(demoBookings.id, id), eq(demoBookings.learnerId, learner.id)))
    .limit(1)

  if (!booking) {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })
  }
  if (!['confirmed', 'completed', 'continued'].includes(booking.status)) {
    return NextResponse.json({ error: 'Tutor contact is available after the demo booking is confirmed.' }, { status: 409 })
  }
  if (
    booking.tutorRole !== 'tutor' ||
    booking.tutorAccountStatus !== 'active' ||
    booking.verificationStatus !== 'approved' ||
    !booking.shareContact ||
    (!booking.phone && !booking.whatsapp)
  ) {
    return NextResponse.json({ error: 'This tutor has not enabled contact sharing.' }, { status: 404 })
  }

  return NextResponse.json({
    phone: booking.phone,
    whatsapp: booking.whatsapp
      ? `https://wa.me/${booking.whatsapp.replace(/\D/g, '')}`
      : null,
  }, { headers: { 'Cache-Control': 'no-store, private' } })
}
