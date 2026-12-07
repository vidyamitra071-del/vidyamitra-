import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { learnerProfiles } from '@/lib/db/schema'

const profileSchema = z.object({
  city: z.string().trim().max(80),
  learningGoals: z.string().trim().max(2000),
  interests: z.array(z.string().trim().min(1).max(80)).max(20),
  preferredMode: z.enum(['online', 'offline', 'both']),
}).strict()

export async function PUT(request: Request) {
  const learner = await requestHasRole(request, 'learner')
  if (!learner) {
    return NextResponse.json({ error: 'Sign in with a learner account to update your profile.' }, { status: 401 })
  }

  const parsed = profileSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Check your profile details and try again.' }, { status: 400 })
  }

  const updatedAt = new Date()
  try {
    await db.insert(learnerProfiles).values({
      userId: learner.id,
      city: parsed.data.city || null,
      learningGoals: parsed.data.learningGoals || null,
      interests: parsed.data.interests,
      preferredMode: parsed.data.preferredMode,
      updatedAt,
    }).onConflictDoUpdate({
      target: learnerProfiles.userId,
      set: {
        city: parsed.data.city || null,
        learningGoals: parsed.data.learningGoals || null,
        interests: parsed.data.interests,
        preferredMode: parsed.data.preferredMode,
        updatedAt,
      },
    })
  } catch (error) {
    console.error('[learner-profile] Save failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'We could not save your profile.' }, { status: 500 })
  }

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
