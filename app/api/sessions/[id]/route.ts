import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, regularSessions } from '@/lib/db/schema'

const updateSchema = z.object({
  action: z.enum(['complete', 'cancel']),
}).strict()

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const currentUser = await getRequestUser(request)

  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json(
      { error: 'Sign in with a learner or tutor account to update sessions.' },
      { status: 401 },
    )
  }

  const { id } = await context.params

  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid session ID.' }, { status: 400 })
  }

  const parsed = updateSchema.safeParse(
    await request.json().catch(() => null),
  )

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Choose a valid session update.' },
      { status: 400 },
    )
  }

  const result = await db.transaction(async (tx) => {
    const [session] = await tx
      .select({
        id: regularSessions.id,
        status: regularSessions.status,
        scheduledAt: regularSessions.scheduledAt,
        learnerId: demoBookings.learnerId,
        tutorId: demoBookings.tutorId,
        bookingStatus: demoBookings.status,
      })
      .from(regularSessions)
      .innerJoin(
        demoBookings,
        eq(demoBookings.id, regularSessions.bookingId),
      )
      .where(eq(regularSessions.id, id))
      .limit(1)
      .for('update')

    if (
      !session ||
      (session.learnerId !== currentUser.id &&
        session.tutorId !== currentUser.id)
    ) {
      return { status: 404 as const, error: 'Session not found.' }
    }

    if (
      session.bookingStatus !== 'continued' ||
      session.status !== 'scheduled'
    ) {
      return {
        status: 409 as const,
        error: 'This session can no longer be updated.',
      }
    }

    if (
      parsed.data.action === 'complete' &&
      (currentUser.role !== 'tutor' ||
        session.tutorId !== currentUser.id)
    ) {
      return {
        status: 403 as const,
        error: 'Only the tutor can mark a session completed.',
      }
    }

    if (
      parsed.data.action === 'complete' &&
      session.scheduledAt.getTime() > Date.now()
    ) {
      return {
        status: 409 as const,
        error: 'A future session cannot be marked completed.',
      }
    }

    await tx.execute(
      sql`SELECT set_config('vidyamitra.actor_id', ${currentUser.id}, true)`,
    )

    const [updated] = await tx
      .update(regularSessions)
      .set({
        status:
          parsed.data.action === 'complete' ? 'completed' : 'cancelled',
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(regularSessions.id, id),
          eq(regularSessions.status, 'scheduled'),
        ),
      )
      .returning({
        id: regularSessions.id,
        status: regularSessions.status,
        scheduledAt: regularSessions.scheduledAt,
      })

    if (!updated) {
      return {
        status: 409 as const,
        error: 'This session changed. Refresh and try again.',
      }
    }

    return { status: 200 as const, session: updated }
  })

  if (result.status !== 200) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    )
  }

  return NextResponse.json(result.session)
}