
import { getActiveUserById } from '@/lib/auth-server'
import type { UserRole } from '@/lib/db/schema'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { isUnauthenticatedAuthError } from '@/lib/supabase/errors'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'

export type RequestUser = {
  id: string
  name: string
  email: string
  authEmail: string
  role: UserRole
}

export async function getRequestUser(
  request: Request,
): Promise<RequestUser | null> {
  const supabase = await createSupabaseServerClient()

  const authorization = request.headers.get('authorization')
  const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]

  const { data, error } = await supabase.auth.getUser(bearerToken)

  if (error) {
    if (isUnauthenticatedAuthError(error)) return null
    throw error
  }

  if (!data.user?.email) return null

  const authEmail = data.user.email.trim().toLowerCase()
  const profile = await getActiveUserById(data.user.id)

  if (!profile) return null

  // The database profile email must match the verified Auth email.
  if (profile.email.trim().toLowerCase() !== authEmail) {
    return null
  }

  // Only the designated account can use the Admin role.
  if (profile.role === 'admin' && !isDesignatedAdminEmail(authEmail)) {
    return null
  }

  return {
    ...profile,
    authEmail,
  }
}

export async function requestHasRole(
  request: Request,
  role: UserRole,
) {
  const currentUser = await getRequestUser(request)

  return currentUser?.role === role ? currentUser : null
}
