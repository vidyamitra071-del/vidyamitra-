import { and, count, desc, eq, gt, lte } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser, requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, profiles, tutorAvailability, tutorProfiles, tutorUnavailableDates } from '@/lib/db/schema'
import { publicTutorVisibilityConditions } from '@/lib/tutor-visibility'

const bookingSchema = z.object({
  tutorId: z.uuid(),
  scheduledAt: z.iso.datetime({ offset: true }),
  demoFee: z.string().trim().regex(/^\d{1,8}(?:\.\d{1,2})?$/, 'Enter a fee in rupees with up to two decimal places.'),
})
const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const bookingStatuses = ['requested', 'confirmed', 'completed', 'cancelled', 'continued', 'not_continued'] as const

export async function GET(request: Request) {
  const currentUser = await getRequestUser(request)
  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json({ error: 'Sign in with a learner or tutor account to view bookings.' }, { status: 401 })
  }

  const params = new URL(request.url).searchParams
  const pageInput = Number(params.get('page') ?? '1')
  const page = Number.isSafeInteger(pageInput) && pageInput > 0 ? pageInput : 1
  const pageSize = 20
  const status = params.get('status') ?? 'all'
  if (status !== 'all' && !bookingStatuses.includes(status as typeof bookingStatuses[number])) {
    return NextResponse.json({ error: 'Choose a valid booking status.' }, { status: 400 })
  }

  const participantId = currentUser.role === 'learner' ? demoBookings.learnerId : demoBookings.tutorId
  const otherParticipantId = currentUser.role === 'learner' ? demoBookings.tutorId : demoBookings.learnerId
  const conditions = [eq(participantId, currentUser.id)]
  if (status !== 'all') conditions.push(eq(demoBookings.status, status))

  const [bookings, totals] = await Promise.all([
    db.select({
      id: demoBookings.id,
      otherName: profiles.name,
      status: demoBookings.status,
      scheduledAt: demoBookings.scheduledAt,
      demoFee: demoBookings.demoFee,
    }).from(demoBookings)
      .innerJoin(profiles, eq(profiles.id, otherParticipantId))
      .where(and(...conditions))
      .orderBy(desc(demoBookings.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(demoBookings).where(and(...conditions)),
  ])
  return NextResponse.json({ bookings, total: totals[0]?.total ?? 0, page, pageSize }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST(request: Request) {
  const learner = await requestHasRole(request, 'learner')
  if (!learner) return NextResponse.json({ error: 'Sign in with a learner account to request a demo.' }, { status: 401 })
  const parsed = bookingSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const invalidFee = parsed.error.issues.some((issue) => issue.path[0] === 'demoFee')
    return NextResponse.json({ error: invalidFee ? 'Enter a demo fee in rupees with up to two decimal places.' : 'Choose a future time for your demo session.' }, { status: 400 })
  }
  const scheduledAt = new Date(parsed.data.scheduledAt)
  if (scheduledAt.getTime() <= Date.now()) return NextResponse.json({ error: 'The demo time must be in the future.' }, { status: 400 })

  const [tutor] = await db
    .select({ userId: tutorProfiles.userId, demoFee: tutorProfiles.demoFee, timezone: tutorProfiles.timezone })
    .from(tutorProfiles)
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(and(eq(tutorProfiles.userId, parsed.data.tutorId), ...publicTutorVisibilityConditions()))
    .limit(1)
  if (!tutor) return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })

  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: tutor.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const parts = Object.fromEntries(formatter.formatToParts(scheduledAt).map((part) => [part.type, part.value]))
  const weekday = weekdayIndex[parts.weekday]
  const time = `${parts.hour}:${parts.minute}`
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: tutor.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(scheduledAt)
  const [unavailable] = await db.select({ id: tutorUnavailableDates.id }).from(tutorUnavailableDates).where(and(eq(tutorUnavailableDates.tutorId, tutor.userId), eq(tutorUnavailableDates.date, localDate))).limit(1)
  if (unavailable) return NextResponse.json({ error: 'The tutor is unavailable on that date.' }, { status: 409 })

  const [slot] = await db
    .select({ id: tutorAvailability.id })
    .from(tutorAvailability)
    .where(and(eq(tutorAvailability.tutorId, tutor.userId), eq(tutorAvailability.weekday, weekday), lte(tutorAvailability.startTime, time), gt(tutorAvailability.endTime, time)))
    .limit(1)
  if (!slot) return NextResponse.json({ error: 'Choose a time inside the tutor’s available hours.' }, { status: 409 })

  const [booking] = await db.insert(demoBookings).values({
    id: crypto.randomUUID(),
    learnerId: learner.id,
    tutorId: tutor.userId,
    scheduledAt,
    demoFee: parsed.data.demoFee,
    status: 'requested',
  }).returning({ id: demoBookings.id, status: demoBookings.status, demoFee: demoBookings.demoFee })

  return NextResponse.json(booking, { status: 201 })
}
