import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, regularSessions } from '@/lib/db/schema'

const updateSchema = z.object({ action: z.enum(['complete', 'cancel']) }).strict()

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const currentUser = await getRequestUser(request)
  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json({ error: 'Sign in with a learner or tutor account to update sessions.' }, { status: 401 })
  }
  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Invalid session ID.' }, { status: 400 })
  const parsed = updateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid session update.' }, { status: 400 })

  const [session] = await db.select({
    id: regularSessions.id,
    status: regularSessions.status,
    scheduledAt: regularSessions.scheduledAt,
    learnerId: demoBookings.learnerId,
    tutorId: demoBookings.tutorId,
    bookingStatus: demoBookings.status,
  }).from(regularSessions)
    .innerJoin(demoBookings, eq(demoBookings.id, regularSessions.bookingId))
    .where(eq(regularSessions.id, id))
    .limit(1)
  if (!session || (session.learnerId !== currentUser.id && session.tutorId !== currentUser.id)) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 })
  }
  if (session.bookingStatus !== 'continued' || session.status !== 'scheduled') {
    return NextResponse.json({ error: 'This session can no longer be updated.' }, { status: 409 })
  }
  if (parsed.data.action === 'complete' && currentUser.role !== 'tutor') {
    return NextResponse.json({ error: 'Only the tutor can mark a session completed.' }, { status: 403 })
  }
  if (parsed.data.action === 'complete' && session.scheduledAt.getTime() > Date.now()) {
    return NextResponse.json({ error: 'A future session cannot be marked completed.' }, { status: 409 })
  }

  const [updated] = await db.update(regularSessions).set({
    status: parsed.data.action === 'complete' ? 'completed' : 'cancelled',
    updatedAt: new Date(),
  }).where(and(
    eq(regularSessions.id, id),
    eq(regularSessions.status, 'scheduled'),
  )).returning({
    id: regularSessions.id,
    status: regularSessions.status,
    scheduledAt: regularSessions.scheduledAt,
  })
  if (!updated) return NextResponse.json({ error: 'This session changed. Refresh and try again.' }, { status: 409 })
  return NextResponse.json(updated)
}
