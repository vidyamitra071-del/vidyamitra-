import { z } from 'zod'

export type OnboardingRole = 'learner' | 'tutor'
export const onboardingBodySchema = z.object({ role: z.enum(['learner', 'tutor']).optional() }).strict()

type ResolveOnboardingInput = {
  authenticatedUserId: string | null
  profileUserId: string | null
  profileRole: string | null
  requestedRole?: OnboardingRole
  metadataRole?: unknown
  hasLearnerIdentity: boolean
  hasLearnerProfile: boolean
  hasTutorIdentity: boolean
  hasTutorProfile: boolean
}

export type OnboardingDecision =
  | { ok: true; role: OnboardingRole; recovered: boolean }
  | { ok: false; status: 400 | 401 | 403 | 404 | 409; error: string; code: string }

export function resolveOnboardingRequest(input: ResolveOnboardingInput): OnboardingDecision {
  if (!input.authenticatedUserId) {
    return { ok: false, status: 401, error: 'Sign in to continue.', code: 'UNAUTHENTICATED' }
  }
  if (!input.profileUserId || input.profileUserId !== input.authenticatedUserId) {
    return { ok: false, status: 404, error: 'Your account profile is not ready. Please try again.', code: 'PROFILE_NOT_FOUND' }
  }
  if (input.profileRole === 'admin') {
    return { ok: false, status: 403, error: 'Administrator accounts cannot use learner or tutor onboarding.', code: 'ADMIN_NOT_ALLOWED' }
  }
  if (input.hasLearnerIdentity && input.hasTutorIdentity) {
    return { ok: false, status: 409, error: 'Your account setup needs support before it can continue.', code: 'CONFLICTING_IDENTITIES' }
  }

  const establishedRole = input.hasLearnerIdentity
    ? 'learner'
    : input.hasTutorIdentity
      ? 'tutor'
      : null
  if (establishedRole && input.requestedRole && establishedRole !== input.requestedRole) {
    return { ok: false, status: 409, error: 'Your account type is already set and cannot be changed.', code: 'ROLE_LOCKED' }
  }
  if (input.hasLearnerProfile && input.requestedRole === 'tutor') {
    return { ok: false, status: 409, error: 'Your account type is already set and cannot be changed.', code: 'ROLE_LOCKED' }
  }
  if (input.hasTutorProfile && input.requestedRole === 'learner') {
    return { ok: false, status: 409, error: 'Your account type is already set and cannot be changed.', code: 'ROLE_LOCKED' }
  }

  const metadataRole = input.metadataRole === 'learner' || input.metadataRole === 'tutor'
    ? input.metadataRole
    : null
  const role = establishedRole ?? input.requestedRole ?? metadataRole ?? input.profileRole

  if (input.profileRole !== 'learner' && input.profileRole !== 'tutor') {
    return { ok: false, status: 403, error: 'This account cannot use learner or tutor onboarding.', code: 'ROLE_NOT_ALLOWED' }
  }
  if (input.profileRole === 'tutor' && role !== 'tutor') {
    return { ok: false, status: 409, error: 'Your account type is already set and cannot be changed.', code: 'ROLE_LOCKED' }
  }
  if (role !== 'learner' && role !== 'tutor') {
    return { ok: false, status: 400, error: 'Choose a learner or tutor account.', code: 'ROLE_REQUIRED' }
  }

  const completeBefore = role === 'learner'
    ? input.hasLearnerIdentity && input.hasLearnerProfile
    : input.hasTutorIdentity && input.hasTutorProfile

  return { ok: true, role, recovered: !completeBefore }
}
