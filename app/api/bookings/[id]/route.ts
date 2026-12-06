
import { and, eq, or, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, demoBookings } from '@/lib/db/schema'

const transitionSchema = z.object({
  action: z.enum(['confirm', 'cancel', 'complete', 'continue', 'decline']),
})

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const currentUser = await getRequestUser(request)

  if (
    !currentUser ||
    !['learner', 'tutor'].includes(currentUser.role)
  ) {
    return NextResponse.json(
      { error: 'Sign in to continue.' },
      { status: 401 },
    )
  }

  const { id } = await context.params

  const parsed = transitionSchema.safeParse(
    await request.json().catch(() => null),
  )

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Choose a valid booking update.' },
      { status: 400 },
    )
  }

  const [booking] = await db
    .select({
      learnerId: demoBookings.learnerId,
      tutorId: demoBookings.tutorId,
      status: demoBookings.status,
    })
    .from(demoBookings)
    .where(eq(demoBookings.id, id))
    .limit(1)

  if (
    !booking ||
    (booking.learnerId !== currentUser.id &&
      booking.tutorId !== currentUser.id)
  ) {
    return NextResponse.json(
      { error: 'Booking not found.' },
      { status: 404 },
    )
  }

  const updates: Record<string, unknown> = {
    updatedAt: new Date(),
  }

  if (
    parsed.data.action === 'confirm' &&
    currentUser.role === 'tutor' &&
    booking.status === 'requested'
  ) {
    updates.status = 'confirmed'
  } else if (
    parsed.data.action === 'complete' &&
    currentUser.role === 'tutor' &&
    booking.status === 'confirmed'
  ) {
    updates.status = 'completed'
  } else if (
    parsed.data.action === 'cancel' &&
    booking.status === 'requested' &&
    currentUser.role === 'learner'
  ) {
    updates.status = 'cancelled'
  } else if (
    parsed.data.action === 'decline' &&
    booking.status === 'requested' &&
    currentUser.role === 'tutor'
  ) {
    updates.status = 'cancelled'
  } else if (
    parsed.data.action === 'cancel' &&
    booking.status === 'confirmed'
  ) {
    updates.status = 'cancelled'
  } else if (
    parsed.data.action === 'continue' &&
    currentUser.role === 'learner' &&
    booking.status === 'completed'
  ) {
    updates.status = 'continued'
    updates.learnerDecisionAt = new Date()
  } else if (
    parsed.data.action === 'decline' &&
    currentUser.role === 'learner' &&
    booking.status === 'completed'
  ) {
    updates.status = 'not_continued'
    updates.learnerDecisionAt = new Date()
  } else {
    return NextResponse.json(
      { error: 'That update is not available for this booking.' },
      { status: 409 },
    )
  }

  const updated = await db.transaction(async (tx) => {
    // Set actor context only for this transaction.
    await tx.execute(
      sql`SELECT set_config('vidyamitra.actor_id', ${currentUser.id}, true)`,
    )

    // Recheck ownership and status to prevent stale or unauthorized updates.
    const [result] = await tx
      .update(demoBookings)
      .set(updates)
      .where(
        and(
          eq(demoBookings.id, id),
          eq(demoBookings.status, booking.status),
          or(
            eq(demoBookings.learnerId, currentUser.id),
            eq(demoBookings.tutorId, currentUser.id),
          ),
        ),
      )
      .returning({
        id: demoBookings.id,
        status: demoBookings.status,
      })

    if (!result) return null

    // Audit logging succeeds or the booking update rolls back.
    await tx.insert(adminAuditLog).values({
      id: crypto.randomUUID(),
      actorId: currentUser.id,
      action: `booking_${parsed.data.action}`,
      targetType: 'demo_booking',
      targetId: id,
    })

    return result
  })

  if (!updated) {
    return NextResponse.json(
      { error: 'This booking changed. Refresh and try again.' },
      { status: 409 },
    )
  }

  return NextResponse.json(updated)
}
