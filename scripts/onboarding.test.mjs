import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { onboardingBodySchema, resolveOnboardingRequest } from '../lib/onboarding-policy.ts'
import { requestWelcomeEmailBestEffort } from '../lib/auth/welcome-email-client.ts'

const base = {
  authenticatedUserId: 'auth-user-1',
  profileUserId: 'auth-user-1',
  profileRole: 'learner',
  hasLearnerIdentity: false,
  hasLearnerProfile: false,
  hasTutorIdentity: false,
  hasTutorProfile: false,
}

test('fresh learner onboarding is allowed for the authenticated base profile', () => {
  assert.deepEqual(resolveOnboardingRequest({ ...base, requestedRole: 'learner' }), {
    ok: true,
    role: 'learner',
    recovered: true,
  })
})

test('fresh tutor onboarding is allowed from a learner-default base profile', () => {
  assert.deepEqual(resolveOnboardingRequest({ ...base, requestedRole: 'tutor' }), {
    ok: true,
    role: 'tutor',
    recovered: true,
  })
})

test('a failed tutor signup can be retried from its Auth metadata without an identity row', () => {
  assert.deepEqual(resolveOnboardingRequest({ ...base, metadataRole: 'tutor' }), {
    ok: true,
    role: 'tutor',
    recovered: true,
  })
})

test('repeating onboarding for a complete learner remains the learner role', () => {
  assert.deepEqual(resolveOnboardingRequest({
    ...base,
    hasLearnerIdentity: true,
    hasLearnerProfile: true,
  }), {
    ok: true,
    role: 'learner',
    recovered: false,
  })
})

test('admin accounts are rejected', () => {
  const result = resolveOnboardingRequest({ ...base, profileRole: 'admin', requestedRole: 'learner' })
  assert.equal(result.ok, false)
  assert.equal(result.status, 403)
})

test('an established identity cannot be switched to the other role', () => {
  const result = resolveOnboardingRequest({
    ...base,
    hasLearnerIdentity: true,
    requestedRole: 'tutor',
  })
  assert.equal(result.ok, false)
  assert.equal(result.status, 409)
})

test('unauthenticated requests are rejected', () => {
  const result = resolveOnboardingRequest({ ...base, authenticatedUserId: null })
  assert.equal(result.ok, false)
  assert.equal(result.status, 401)
})

test('the request body rejects client-supplied user IDs and non-user roles', () => {
  assert.equal(onboardingBodySchema.safeParse({ role: 'learner' }).success, true)
  assert.equal(onboardingBodySchema.safeParse({ role: 'admin' }).success, false)
  assert.equal(onboardingBodySchema.safeParse({ role: 'learner', userId: 'another-user' }).success, false)
})

test('onboarding retries keep duplicate identity inserts idempotent', async () => {
  const source = await readFile(new URL('../lib/onboarding.ts', import.meta.url), 'utf8')
  assert.equal((source.match(/\.onConflictDoNothing\(\)/g) ?? []).length, 4)
})

test('welcome email failure is logged and does not reject registration flow', async () => {
  const errors = []
  await requestWelcomeEmailBestEffort(async () => new Response(null, { status: 503 }), {
    error: (...args) => errors.push(args),
  })
  await requestWelcomeEmailBestEffort(async () => { throw new TypeError('offline') }, {
    error: (...args) => errors.push(args),
  })
  let requestAborted = false
  await requestWelcomeEmailBestEffort((_input, init) => {
    init.signal.addEventListener('abort', () => { requestAborted = true })
    return new Promise(() => {})
  }, {
    error: (...args) => errors.push(args),
  }, 1)
  assert.equal(errors.length, 3)
  assert.equal(errors[0][1].status, 503)
  assert.equal(errors[1][1].error, 'TypeError')
  assert.equal(errors[2][1].error, 'TimeoutError')
  assert.equal(requestAborted, true)
})

test('sign-in retries onboarding before navigation and signup sends welcome only after onboarding', async () => {
  const source = await readFile(new URL('../components/auth/auth-form.tsx', import.meta.url), 'utf8')
  const onboardingIndex = source.indexOf("const onboarding = await fetch('/api/onboarding'")
  const welcomeIndex = source.indexOf('await requestWelcomeEmailBestEffort()', onboardingIndex)
  const navigationIndex = source.indexOf("router.push('/dashboard')", onboardingIndex)

  assert.ok(onboardingIndex >= 0)
  assert.ok(source.includes('JSON.stringify(isSignUp ? { role } : {})'))
  assert.ok(source.includes('if (isSignUp || recoveredOnboarding)'))
  assert.ok(welcomeIndex > onboardingIndex)
  assert.ok(navigationIndex > welcomeIndex)
})

test('tutor onboarding requires email verification and retains a required mobile field without mobile OTP calls', async () => {
  const source = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  assert.match(source, /name="mobilePhone"[\s\S]*required/)
  assert.match(source, /api\/tutor\/email\/send/)
  assert.match(source, /api\/tutor\/email\/verify/)
  assert.doesNotMatch(source, /api\/tutor\/mobile\/(?:send|verify)/)
  assert.match(source, /mobilePhone: phone\.trim\(\)/)
  assert.match(source, /Verify your registered email before submitting/)
})

test('certificate upload and application submission enforce verified registered email on the server', async () => {
  const certificateRoute = await readFile(new URL('../app/api/tutor/certificates/route.ts', import.meta.url), 'utf8')
  const submitRoute = await readFile(new URL('../app/api/tutor/application/submit/route.ts', import.meta.url), 'utf8')
  assert.match(certificateRoute, /challengeVerifiedAt/)
  assert.match(certificateRoute, /hashTutorEmail\(currentUser\.authEmail\)/)
  assert.match(submitRoute, /emailVerification\?\.verifiedAt/)
  assert.match(submitRoute, /emailVerification\.emailHash !== emailHash/)
  assert.match(submitRoute, /mobilePhone: parsed\.data\.mobilePhone/)
  assert.match(submitRoute, /verificationStatus: 'pending'/)
  assert.match(submitRoute, /profilePublished: false/)
  assert.match(submitRoute, /tx\.update\(tutorProfiles\)/)
  assert.doesNotMatch(submitRoute, /onConflictDoUpdate/)
})

test('email verification resend and attempt limits are enforced in routes', async () => {
  const sendRoute = await readFile(new URL('../app/api/tutor/email/send/route.ts', import.meta.url), 'utf8')
  const verifyRoute = await readFile(new URL('../app/api/tutor/email/verify/route.ts', import.meta.url), 'utf8')
  assert.match(sendRoute, /60_000/)
  assert.match(sendRoute, /5 \* 60_000/)
  assert.match(sendRoute, /api\.resend\.com\/emails/)
  assert.match(sendRoute, /retryAfterSeconds,[\s\S]*status: 503/)
  const onboardingUi = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  assert.match(onboardingUi, /result\?\.retryAfterSeconds[\s\S]*setResendAvailableAt/)
  assert.match(verifyRoute, /attempts >= 5/)
  assert.match(verifyRoute, /verifiedAt: now, otpHash: null/)
})

test('tutor publication visibility still requires approval and publication', async () => {
  const source = await readFile(new URL('../lib/tutor-visibility.ts', import.meta.url), 'utf8')
  assert.match(source, /verificationStatus, 'approved'/)
  assert.match(source, /profilePublished, true/)
})

test('tutor search applies category and subject filters to exact matches while relaxing preference filters for related results', async () => {
  const source = await readFile(new URL('../app/tutors/page.tsx', import.meta.url), 'utf8')
  assert.match(source, /\.where\(and\(\.\.\.conditions, \.\.\.topicConditions, \.\.\.preferenceConditions\)\)/)
  assert.match(source, /\.where\(and\(\.\.\.conditions, \.\.\.topicConditions\)\)/)
})

test('email OTP migration keeps legacy mobile OTP columns for the later cleanup migration', async () => {
  const migration = await readFile(new URL('../drizzle/0015_tutor_email_otp.sql', import.meta.url), 'utf8')
  assert.match(migration, /CREATE TABLE public\.tutor_email_verifications/)
  assert.match(migration, /verification\.verified_at IS NOT NULL/)
  assert.match(migration, /NEW\.mobile_phone IS NOT NULL/)
  assert.doesNotMatch(migration, /DROP COLUMN[^;]*(?:mobile_verified|mobile_otp)/i)
})

test('admin sign-in distinguishes Supabase rejection from post-auth verification failure', async () => {
  const source = await readFile(new URL('../components/auth/auth-form.tsx', import.meta.url), 'utf8')
  assert.match(source, /Admin sign-in rejected by Supabase Auth/)
  assert.match(source, /Administrator verification request failed after authentication/)
  assert.match(source, /We could not verify administrator access\. Please try again\./)
  assert.match(source, /auth\.signOut\(\)/)
})

test('booking contact uses the stored onboarding mobile when no separate contact phone is set', async () => {
  const source = await readFile(new URL('../app/api/bookings/[id]/contact/route.ts', import.meta.url), 'utf8')
  assert.match(source, /COALESCE\(\$\{tutorProfiles\.contactPhone\}, \$\{tutorProfiles\.mobilePhone\}\)/)
  assert.match(source, /!booking\.shareContact/)
  assert.match(source, /verificationStatus !== 'approved'/)
})

test('admin bootstrap removes the trigger-created learner identity after promotion', async () => {
  const source = await readFile(new URL('../scripts/bootstrap-admin.mjs', import.meta.url), 'utf8')
  const promotionIndex = source.indexOf(".from('profiles')")
  const cleanupIndex = source.indexOf(".from('learners')")
  assert.ok(promotionIndex >= 0)
  assert.ok(cleanupIndex > promotionIndex)
  assert.match(source, /An administrator already exists/)
  assert.match(source, /STAGING_ADMIN_BOOTSTRAP_APPROVED/)
})

test('admin certificate failures log only a safe error category', async () => {
  const source = await readFile(new URL('../app/api/admin/certificates/[id]/route.ts', import.meta.url), 'utf8')
  assert.match(source, /console\.error\('Certificate review failed:', \{\s*error: error instanceof Error \? error\.name : 'UnknownError'/)
  assert.doesNotMatch(source, /console\.error\('Certificate review failed:', error\)/)
})
