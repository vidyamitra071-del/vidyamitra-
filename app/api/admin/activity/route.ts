import { desc, eq } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, profiles, regularSessions } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const rawLimit = Number(new URL(request.url).searchParams.get('limit') ?? '50')
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50
  const learners = alias(profiles, 'activity_learners')
  const tutors = alias(profiles, 'activity_tutors')

  const [bookings, sessions] = await Promise.all([
    db.select({
      id: demoBookings.id,
      status: demoBookings.status,
      scheduledAt: demoBookings.scheduledAt,
      demoFee: demoBookings.demoFee,
      createdAt: demoBookings.createdAt,
      learnerId: demoBookings.learnerId,
      learnerName: learners.name,
      tutorId: demoBookings.tutorId,
      tutorName: tutors.name,
    }).from(demoBookings)
      .innerJoin(learners, eq(learners.id, demoBookings.learnerId))
      .innerJoin(tutors, eq(tutors.id, demoBookings.tutorId))
      .orderBy(desc(demoBookings.createdAt))
      .limit(limit),
    db.select({
      id: regularSessions.id,
      bookingId: regularSessions.bookingId,
      status: regularSessions.status,
      scheduledAt: regularSessions.scheduledAt,
      learnerId: demoBookings.learnerId,
      learnerName: learners.name,
      tutorId: demoBookings.tutorId,
      tutorName: tutors.name,
    }).from(regularSessions)
      .innerJoin(demoBookings, eq(demoBookings.id, regularSessions.bookingId))
      .innerJoin(learners, eq(learners.id, demoBookings.learnerId))
      .innerJoin(tutors, eq(tutors.id, demoBookings.tutorId))
      .orderBy(desc(regularSessions.scheduledAt))
      .limit(limit),
  ])

  return NextResponse.json({ bookings, sessions }, { headers: { 'Cache-Control': 'no-store' } })
}
