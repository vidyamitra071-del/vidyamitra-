
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { learners, profiles, tutors, type UserRole } from '@/lib/db/schema'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isUnauthenticatedAuthError } from '@/lib/supabase/errors'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'

export type ActiveUser = {
  id: string
  name: string
  email: string
  role: UserRole
}

export async function getActiveUser(): Promise<ActiveUser | null> {
  const supabase = await createSupabaseServerClient()

  const { data, error } = await supabase.auth.getUser()

  if (error) {
    if (isUnauthenticatedAuthError(error)) return null
    throw error
  }

  if (!data.user?.email) return null

  const profile = await getActiveUserById(data.user.id)

  if (!profile) return null

  const authEmail = data.user.email.trim().toLowerCase()
  const profileEmail = profile.email.trim().toLowerCase()

  // Reject profiles whose email does not match the verified Auth identity.
  if (profileEmail !== authEmail) return null

  // Only the designated account can have Admin access.
  if (profile.role === 'admin' && !isDesignatedAdminEmail(authEmail)) {
    return null
  }

  return profile
}

export async function getActiveUserById(id: string): Promise<ActiveUser | null> {
  const [record] = await db
    .select({
      id: profiles.id,
      name: profiles.name,
      email: profiles.email,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
      learnerId: learners.userId,
      tutorId: tutors.userId,
    })
    .from(profiles)
    .leftJoin(learners, eq(learners.userId, profiles.id))
    .leftJoin(tutors, eq(tutors.userId, profiles.id))
    .where(eq(profiles.id, id))
    .limit(1)

  if (!record || record.accountStatus !== 'active') return null

  const role: UserRole | null = record.role === 'admin'
    ? 'admin'
    : record.tutorId && !record.learnerId
      ? 'tutor'
      : record.learnerId && !record.tutorId
        ? 'learner'
        : null
  if (!role) return null

  return {
    id: record.id,
    name: record.name,
    email: record.email,
    role,
  }
}

export async function requireActiveUser() {
  const currentUser = await getActiveUser()

  if (!currentUser) redirect('/sign-in')

  return currentUser
}

export async function requireRole(role: UserRole) {
  const currentUser = await requireActiveUser()

  if (currentUser.role !== role) redirect('/dashboard')

  return currentUser
}
