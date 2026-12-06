import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { profiles, tutorFavorites, tutorProfiles } from '@/lib/db/schema'
import { publicTutorVisibilityConditions } from '@/lib/tutor-visibility'

const favoriteSchema = z.object({ tutorId: z.uuid() })

export async function POST(request: Request) {
  const learner = await requestHasRole(request, 'learner')
  if (!learner) return NextResponse.json({ error: 'Sign in with a learner account to save tutors.' }, { status: 401 })
  const parsed = favoriteSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid tutor.' }, { status: 400 })
  const [tutor] = await db.select({ userId: tutorProfiles.userId }).from(tutorProfiles).innerJoin(profiles, eq(profiles.id, tutorProfiles.userId)).where(and(eq(tutorProfiles.userId, parsed.data.tutorId), ...publicTutorVisibilityConditions())).limit(1)
  if (!tutor) return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })
  await db.insert(tutorFavorites).values({ id: crypto.randomUUID(), learnerId: learner.id, tutorId: tutor.userId }).onConflictDoNothing()
  return NextResponse.json({ ok: true, favorited: true })
}

export async function DELETE(request: Request) {
  const learner = await requestHasRole(request, 'learner')
  if (!learner) return NextResponse.json({ error: 'Sign in with a learner account to manage saved tutors.' }, { status: 401 })
  const parsed = favoriteSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid tutor.' }, { status: 400 })
  await db.delete(tutorFavorites).where(and(eq(tutorFavorites.learnerId, learner.id), eq(tutorFavorites.tutorId, parsed.data.tutorId)))
  return NextResponse.json({ ok: true, favorited: false })
}
