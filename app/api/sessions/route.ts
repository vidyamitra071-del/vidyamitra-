import { and, asc, eq, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, regularSessions } from '@/lib/db/schema'

const createSchema = z.object({
  bookingId: z.uuid(),
  scheduledAt: z.iso.datetime({ offset: true }),
}).strict()

export async function GET(request: Request) {
  const currentUser = await getRequestUser(request)

  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json(
      { error: 'Sign in with a learner or tutor account to view sessions.' },
      { status: 401 },
    )
  }

  const bookingId = new URL(request.url).searchParams.get('bookingId')

  if (bookingId && !z.uuid().safeParse(bookingId).success) {
    return NextResponse.json(
      { error: 'Choose a valid demo booking.' },
      { status: 400 },
    )
  }

  const filters = [
    or(
      eq(demoBookings.learnerId, currentUser.id),
      eq(demoBookings.tutorId, currentUser.id),
    )!,
    eq(demoBookings.status, 'continued'),
  ]

  if (bookingId) {
    filters.push(eq(regularSessions.bookingId, bookingId))
  }

  const sessions = await db
    .select({
      id: regularSessions.id,
      bookingId: regularSessions.bookingId,
      scheduledAt: regularSessions.scheduledAt,
      status: regularSessions.status,
      createdAt: regularSessions.createdAt,
      learnerId: demoBookings.learnerId,
      tutorId: demoBookings.tutorId,
    })
    .from(regularSessions)
    .innerJoin(
      demoBookings,
      eq(demoBookings.id, regularSessions.bookingId),
    )
    .where(and(...filters))
    .orderBy(asc(regularSessions.scheduledAt))
    .limit(200)

  return NextResponse.json({ sessions })
}

export async function POST(request: Request) {
  const currentUser = await getRequestUser(request)

  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json(
      { error: 'Sign in with a learner or tutor account to schedule a session.' },
      { status: 401 },
    )
  }

  const parsed = createSchema.safeParse(
    await request.json().catch(() => null),
  )

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Choose a valid booking and session time.' },
      { status: 400 },
    )
  }

  const scheduledAt = new Date(parsed.data.scheduledAt)

  if (scheduledAt.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: 'The session time must be in the future.' },
      { status: 400 },
    )
  }

  const result = await db.transaction(async (tx) => {
    // Lock the booking while validating and creating the session.
    const [booking] = await tx
      .select({
        learnerId: demoBookings.learnerId,
        tutorId: demoBookings.tutorId,
        status: demoBookings.status,
      })
      .from(demoBookings)
      .where(eq(demoBookings.id, parsed.data.bookingId))
      .limit(1)
      .for('update')

    if (
      !booking ||
      (booking.learnerId !== currentUser.id &&
        booking.tutorId !== currentUser.id)
    ) {
      return {
        status: 404 as const,
        error: 'Continued demo booking not found.',
      }
    }

    if (booking.status !== 'continued') {
      return {
        status: 409 as const,
        error:
          'Regular sessions can only be scheduled after the learner continues with the tutor.',
      }
    }

    const [session] = await tx
      .insert(regularSessions)
      .values({
        id: crypto.randomUUID(),
        bookingId: parsed.data.bookingId,
        scheduledAt,
      })
      .onConflictDoNothing({
        target: [
          regularSessions.bookingId,
          regularSessions.scheduledAt,
        ],
      })
      .returning({
        id: regularSessions.id,
        bookingId: regularSessions.bookingId,
        scheduledAt: regularSessions.scheduledAt,
        status: regularSessions.status,
      })

    if (!session) {
      return {
        status: 409 as const,
        error: 'A session is already scheduled for that time.',
      }
    }

    return {
      status: 201 as const,
      session,
    }
  })

  if (result.status !== 201) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    )
  }

  return NextResponse.json(result.session, { status: 201 })
}
