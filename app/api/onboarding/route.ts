import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { learners, learnerProfiles, profiles, tutorProfiles, tutors } from '@/lib/db/schema'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { initializeOnboardingProfile, OnboardingError } from '@/lib/onboarding'
import { onboardingBodySchema, resolveOnboardingRequest } from '@/lib/onboarding-policy'
import { eq } from 'drizzle-orm'

function safeErrorMetadata(error: unknown) {
  if (!error || typeof error !== 'object') {
    return { errorName: 'UnknownError' }
  }

  const candidate = error as {
    name?: unknown
    code?: unknown
    constraint?: unknown
    cause?: { code?: unknown }
  }
  const safeCode = (value: unknown) =>
    typeof value === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(value) ? value : undefined

  return {
    errorName: typeof candidate.name === 'string' ? candidate.name : 'UnknownError',
    code: safeCode(candidate.code),
    causeCode: safeCode(candidate.cause?.code),
    constraint: safeCode(candidate.constraint),
  }
}

export async function POST(request: Request) {
  let stage = 'authentication'

  try {
    const supabase = await createSupabaseServerClient()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user?.id || !data.user.email) {
      if (error) {
        console.error('[onboarding] Auth user lookup failed', {
          status: error.status,
          code: error.code,
          errorName: error.name,
        })
      }
      const unavailable = typeof error?.status === 'number' && error.status >= 500
      return NextResponse.json(
        { error: unavailable ? 'Account setup is temporarily unavailable. Please try again.' : 'Sign in to continue.' },
        { status: unavailable ? 503 : 401 },
      )
    }

    stage = 'request-validation'
    const parsed = onboardingBodySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: 'Choose a learner or tutor account.' }, { status: 400 })
    }

    stage = 'profile-lookup'
    const userId = data.user.id
    const normalizedAuthEmail = data.user.email.trim().toLowerCase()
    const [profile] = await db.select({
      id: profiles.id,
      email: profiles.email,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
    }).from(profiles).where(eq(profiles.id, userId)).limit(1)
    if (!profile || profile.email.trim().toLowerCase() !== normalizedAuthEmail) {
      return NextResponse.json({ error: 'Your account profile is not ready. Please try again.' }, { status: 404 })
    }
    if (profile.accountStatus !== 'active') {
      return NextResponse.json({ error: 'This account cannot use onboarding right now.' }, { status: 403 })
    }

    const [learnerIdentity, learnerProfile, tutorIdentity, tutorProfile] = await Promise.all([
      db.select({ userId: learners.userId }).from(learners).where(eq(learners.userId, userId)).limit(1),
      db.select({ userId: learnerProfiles.userId }).from(learnerProfiles).where(eq(learnerProfiles.userId, userId)).limit(1),
      db.select({ userId: tutors.userId }).from(tutors).where(eq(tutors.userId, userId)).limit(1),
      db.select({ userId: tutorProfiles.userId }).from(tutorProfiles).where(eq(tutorProfiles.userId, userId)).limit(1),
    ])

    const decision = resolveOnboardingRequest({
      authenticatedUserId: userId,
      profileUserId: profile.id,
      profileRole: profile.role,
      requestedRole: parsed.data.role,
      metadataRole: data.user.user_metadata?.role,
      hasLearnerIdentity: learnerIdentity.length > 0,
      hasLearnerProfile: learnerProfile.length > 0,
      hasTutorIdentity: tutorIdentity.length > 0,
      hasTutorProfile: tutorProfile.length > 0,
    })
    if (!decision.ok) {
      return NextResponse.json({ error: decision.error, code: decision.code }, { status: decision.status })
    }

    stage = 'profile-initialization'
    await initializeOnboardingProfile(userId, decision.role)
    return NextResponse.json({ ok: true, role: decision.role, recovered: decision.recovered })
  } catch (error) {
    const metadata = safeErrorMetadata(error)
    console.error('[onboarding] Request failed', { stage, ...metadata })

    if (error instanceof OnboardingError && error.code === 'ROLE_LOCKED') {
      return NextResponse.json(
        { error: 'Your account type is already set and cannot be changed.', code: 'ROLE_LOCKED' },
        { status: 409 },
      )
    }
    if (error instanceof OnboardingError && error.code === 'ACCOUNT_NOT_FOUND') {
      return NextResponse.json(
        { error: 'Your account profile is not ready. Please try again.', code: 'PROFILE_NOT_FOUND' },
        { status: 404 },
      )
    }

    return NextResponse.json(
      { error: 'Account setup is temporarily unavailable. Please try again.', code: 'SETUP_UNAVAILABLE' },
      { status: 500 },
    )
  }
}
