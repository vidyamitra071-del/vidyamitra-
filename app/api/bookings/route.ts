import { and, eq, gte, lte } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, tutorAvailability, tutorProfiles, tutorUnavailableDates } from '@/lib/db/schema'

const bookingSchema = z.object({
  tutorId: z.uuid(),
  scheduledAt: z.iso.datetime({ offset: true }),
  demoFee: z.string().trim().regex(/^\d{1,8}(?:\.\d{1,2})?$/, 'Enter a fee in rupees with up to two decimal places.'),
})
const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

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
    .where(and(eq(tutorProfiles.userId, parsed.data.tutorId), eq(tutorProfiles.profilePublished, true)))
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
    .where(and(eq(tutorAvailability.tutorId, tutor.userId), eq(tutorAvailability.weekday, weekday), lte(tutorAvailability.startTime, time), gte(tutorAvailability.endTime, time)))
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
