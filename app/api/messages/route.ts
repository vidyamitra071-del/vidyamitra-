import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { demoBookings, messages } from '@/lib/db/schema'

const messageSchema = z.object({ bookingId: z.string().min(1).max(200), body: z.string().trim().min(1).max(4000) })
const markReadSchema = z.object({ bookingId: z.uuid() }).strict()

export async function GET(request: Request) {
  const currentUser = await getRequestUser(request)
  if (!currentUser) return NextResponse.json({ error: 'Sign in to view messages.' }, { status: 401 })
  const bookingId = new URL(request.url).searchParams.get('bookingId')
  if (!bookingId) return NextResponse.json({ error: 'Choose a booking.' }, { status: 400 })
  const [booking] = await db
    .select({ id: demoBookings.id, learnerId: demoBookings.learnerId, tutorId: demoBookings.tutorId, status: demoBookings.status })
    .from(demoBookings)
    .where(eq(demoBookings.id, bookingId))
    .limit(1)
  if (!booking || (booking.learnerId !== currentUser.id && booking.tutorId !== currentUser.id)) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  if (!['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status)) return NextResponse.json({ error: 'Messaging opens after a demo is confirmed.' }, { status: 409 })
  const rows = await db.select({ id: messages.id, senderId: messages.senderId, body: messages.body, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.bookingId, bookingId), or(eq(messages.senderId, currentUser.id), eq(messages.recipientId, currentUser.id))))
    .orderBy(asc(messages.createdAt))
    .limit(200)
  return NextResponse.json({ messages: rows })
}

export async function POST(request: Request) {
  const currentUser = await getRequestUser(request)
  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) return NextResponse.json({ error: 'Sign in to send a message.' }, { status: 401 })
  const parsed = messageSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Write a message of up to 4,000 characters.' }, { status: 400 })
  const [booking] = await db
    .select({ id: demoBookings.id, learnerId: demoBookings.learnerId, tutorId: demoBookings.tutorId, status: demoBookings.status })
    .from(demoBookings)
    .where(eq(demoBookings.id, parsed.data.bookingId))
    .limit(1)
  if (!booking || (booking.learnerId !== currentUser.id && booking.tutorId !== currentUser.id)) return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  if (!['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status)) return NextResponse.json({ error: 'Messaging opens after a demo is confirmed.' }, { status: 409 })
  const recipientId = booking.learnerId === currentUser.id ? booking.tutorId : booking.learnerId
  const [message] = await db.insert(messages).values({
    id: crypto.randomUUID(),
    bookingId: booking.id,
    senderId: currentUser.id,
    recipientId,
    body: parsed.data.body,
  }).returning({ id: messages.id, senderId: messages.senderId, body: messages.body, createdAt: messages.createdAt })
  return NextResponse.json(message, { status: 201 })
}

export async function PATCH(request: Request) {
  const currentUser = await getRequestUser(request)
  if (!currentUser || !['learner', 'tutor'].includes(currentUser.role)) {
    return NextResponse.json({ error: 'Sign in to update message status.' }, { status: 401 })
  }

  const parsed = markReadSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid conversation.' }, { status: 400 })

  const [booking] = await db
    .select({ id: demoBookings.id, learnerId: demoBookings.learnerId, tutorId: demoBookings.tutorId, status: demoBookings.status })
    .from(demoBookings)
    .where(eq(demoBookings.id, parsed.data.bookingId))
    .limit(1)
  if (!booking || (booking.learnerId !== currentUser.id && booking.tutorId !== currentUser.id)) {
    return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
  }
  if (!['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status)) {
    return NextResponse.json({ error: 'Messaging opens after a demo is confirmed.' }, { status: 409 })
  }

  await db.update(messages)
    .set({ readAt: new Date() })
    .where(and(
      eq(messages.bookingId, booking.id),
      eq(messages.recipientId, currentUser.id),
      isNull(messages.readAt),
    ))

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
