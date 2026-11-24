import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorAvailability, tutorUnavailableDates } from '@/lib/db/schema'

const slotSchema = z.object({
  weekday: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
}).refine((slot) => slot.endTime > slot.startTime)
const scheduleSchema = z.object({
  slots: z.array(slotSchema).max(35),
  unavailableDates: z.array(z.object({ date: z.iso.date(), reason: z.string().trim().max(160).optional() })).max(60),
})

export async function PUT(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')
  if (!currentUser) return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })
  const parsed = scheduleSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check your availability details.' }, { status: 400 })

  const uniqueSlots = new Set(parsed.data.slots.map((slot) => `${slot.weekday}-${slot.startTime}-${slot.endTime}`))
  const uniqueDates = new Set(parsed.data.unavailableDates.map((item) => item.date))
  if (uniqueSlots.size !== parsed.data.slots.length || uniqueDates.size !== parsed.data.unavailableDates.length) {
    return NextResponse.json({ error: 'Remove duplicate availability entries.' }, { status: 400 })
  }

  await db.transaction(async (tx) => {
    await tx.delete(tutorAvailability).where(eq(tutorAvailability.tutorId, currentUser.id))
    await tx.delete(tutorUnavailableDates).where(eq(tutorUnavailableDates.tutorId, currentUser.id))
    if (parsed.data.slots.length) {
      await tx.insert(tutorAvailability).values(parsed.data.slots.map((slot) => ({ id: crypto.randomUUID(), tutorId: currentUser.id, ...slot })))
    }
    if (parsed.data.unavailableDates.length) {
      await tx.insert(tutorUnavailableDates).values(parsed.data.unavailableDates.map((item) => ({ id: crypto.randomUUID(), tutorId: currentUser.id, ...item })))
    }
  })
  return NextResponse.json({ ok: true })
}
