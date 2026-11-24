import { and, eq, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, demoBookings } from '@/lib/db/schema'

const transitionSchema = z.object({ action: z.enum(['confirm', 'cancel', 'complete', 'continue', 'decline']) })

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const currentUser = await getRequestUser(request)
  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  const { id } = await context.params
  const parsed = transitionSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid booking update.' }, { status: 400 })

  const [booking] = await db.select({ learnerId: demoBookings.learnerId, tutorId: demoBookings.tutorId, status: demoBookings.status }).from(demoBookings).where(eq(demoBookings.id, id)).limit(1)
  if (!booking || (booking.learnerId !== currentUser.id && booking.tutorId !== currentUser.id)) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 })

  const updates: Record<string, unknown> = { updatedAt: new Date() }
  const where = [eq(demoBookings.id, id)]
  if (parsed.data.action === 'confirm' && currentUser.role === 'tutor' && booking.status === 'requested') updates.status = 'confirmed'
  else if (parsed.data.action === 'complete' && currentUser.role === 'tutor' && booking.status === 'confirmed') updates.status = 'completed'
  else if (parsed.data.action === 'cancel' && booking.status === 'requested' && currentUser.role === 'learner') updates.status = 'cancelled'
  else if (parsed.data.action === 'cancel' && booking.status === 'confirmed') updates.status = 'cancelled'
  else if (parsed.data.action === 'continue' && currentUser.role === 'learner' && booking.status === 'completed') {
    updates.status = 'continued'
    updates.learnerDecisionAt = new Date()
  } else if (parsed.data.action === 'decline' && currentUser.role === 'learner' && booking.status === 'completed') {
    updates.status = 'not_continued'
    updates.learnerDecisionAt = new Date()
  } else return NextResponse.json({ error: 'That update is not available for this booking.' }, { status: 409 })

  where.push(eq(demoBookings.status, booking.status))
  const [updated] = await db.update(demoBookings).set(updates).where(and(...where)).returning({ id: demoBookings.id, status: demoBookings.status })
  if (!updated) return NextResponse.json({ error: 'This booking changed. Refresh and try again.' }, { status: 409 })
  await db.insert(adminAuditLog).values({ id: crypto.randomUUID(), actorId: currentUser.id, action: `booking_${parsed.data.action}`, targetType: 'demo_booking', targetId: id })
  return NextResponse.json(updated)
}
