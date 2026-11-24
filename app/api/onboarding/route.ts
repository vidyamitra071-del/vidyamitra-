import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { learnerProfiles, profiles, tutorProfiles } from '@/lib/db/schema'

const bodySchema = z.object({ role: z.enum(['learner', 'tutor']) })

export async function POST(request: Request) {
  const currentUser = await getRequestUser(request)
  if (!currentUser) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a learner or tutor account.' }, { status: 400 })

  try {
    await db.transaction(async (tx) => {
      const [record] = await tx
        .select({ role: profiles.role })
        .from(profiles)
        .where(eq(profiles.id, currentUser.id))
        .limit(1)
      if (!record) throw new Error('ACCOUNT_NOT_FOUND')

      const [learnerProfile] = await tx
        .select({ userId: learnerProfiles.userId })
        .from(learnerProfiles)
        .where(eq(learnerProfiles.userId, currentUser.id))
        .limit(1)
      const [tutorProfile] = await tx
        .select({ userId: tutorProfiles.userId })
        .from(tutorProfiles)
        .where(eq(tutorProfiles.userId, currentUser.id))
        .limit(1)

      if (record.role === 'admin') throw new Error('ROLE_LOCKED')
      if (parsed.data.role === 'tutor' && learnerProfile) throw new Error('ROLE_LOCKED')
      if (parsed.data.role === 'learner' && tutorProfile) throw new Error('ROLE_LOCKED')
      if (record.role === 'tutor' && parsed.data.role !== 'tutor') throw new Error('ROLE_LOCKED')

      if (parsed.data.role === 'tutor') {
        await tx
          .update(profiles)
          .set({ role: 'tutor', updatedAt: new Date() })
          .where(and(eq(profiles.id, currentUser.id), eq(profiles.role, 'learner')))
        await tx.insert(tutorProfiles).values({ userId: currentUser.id }).onConflictDoNothing()
      } else {
        await tx.insert(learnerProfiles).values({ userId: currentUser.id }).onConflictDoNothing()
      }
    })
  } catch (error) {
    const locked = error instanceof Error && error.message === 'ROLE_LOCKED'
    const missingAccount = error instanceof Error && error.message === 'ACCOUNT_NOT_FOUND'
    if (!locked) {
      const databaseCode =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code.slice(0, 8)
          : undefined
      console.error('[onboarding] Profile initialization failed', {
        reason: missingAccount ? 'account_not_found' : 'database_error',
        databaseCode,
      })
    }
    return NextResponse.json(
      { error: locked ? 'Your account type is already set.' : 'We could not finish setting up your account.' },
      { status: locked ? 409 : 500 },
    )
  }

  return NextResponse.json({ ok: true })
}
