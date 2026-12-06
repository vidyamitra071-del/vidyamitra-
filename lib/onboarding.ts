import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { learnerProfiles, learners, profiles, tutorProfiles, tutors } from '@/lib/db/schema'

export type OnboardingRole = 'learner' | 'tutor'

export class OnboardingError extends Error {
  constructor(readonly code: 'ACCOUNT_NOT_FOUND' | 'ROLE_LOCKED') {
    super(code)
  }
}

export async function initializeOnboardingProfile(userId: string, role: OnboardingRole) {
  await db.transaction(async (tx) => {
    const [record] = await tx
      .select({ role: profiles.role })
      .from(profiles)
      .where(eq(profiles.id, userId))
      .limit(1)
      .for('update')
    if (!record) throw new OnboardingError('ACCOUNT_NOT_FOUND')

    const [learnerProfile] = await tx
      .select({ userId: learnerProfiles.userId })
      .from(learnerProfiles)
      .where(eq(learnerProfiles.userId, userId))
      .limit(1)
    const [tutorProfile] = await tx
      .select({ userId: tutorProfiles.userId })
      .from(tutorProfiles)
      .where(eq(tutorProfiles.userId, userId))
      .limit(1)
    const [learnerIdentity] = await tx
      .select({ userId: learners.userId })
      .from(learners)
      .where(eq(learners.userId, userId))
      .limit(1)
    const [tutorIdentity] = await tx
      .select({ userId: tutors.userId })
      .from(tutors)
      .where(eq(tutors.userId, userId))
      .limit(1)

    if (record.role === 'admin') throw new OnboardingError('ROLE_LOCKED')
    if (role === 'tutor' && (learnerIdentity || learnerProfile)) throw new OnboardingError('ROLE_LOCKED')
    if (role === 'learner' && (tutorIdentity || tutorProfile)) throw new OnboardingError('ROLE_LOCKED')
    if (record.role === 'tutor' && role !== 'tutor') throw new OnboardingError('ROLE_LOCKED')

    if (role === 'tutor') {
      await tx
        .update(profiles)
        .set({ role: 'tutor', updatedAt: new Date() })
        .where(and(eq(profiles.id, userId), eq(profiles.role, 'learner')))
      await tx.insert(tutors).values({ userId }).onConflictDoNothing()
      await tx.insert(tutorProfiles).values({ userId }).onConflictDoNothing()
    } else {
      await tx.insert(learners).values({ userId }).onConflictDoNothing()
      await tx.insert(learnerProfiles).values({ userId }).onConflictDoNothing()
    }
  })
}
