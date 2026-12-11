import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  getTutorProfileChecklist,
  onboardingBodySchema,
  resolveOnboardingRequest,
} from '../lib/onboarding-policy.ts'
import { requestWelcomeEmailBestEffort } from '../lib/auth/welcome-email-client.ts'
import { getContactRateLimitIp } from '../lib/contact-rate-limit.ts'
import { renderTutorNotification } from '../lib/email/tutor-notification-templates.ts'
import {
  isRetryableTutorNotificationFailure,
  isStaleTutorNotification,
} from '../lib/email/tutor-notification-policy.ts'
import { createTutorDraftSaveQueue } from '../lib/tutor-draft-save-queue.ts'
import { flushBeforeTutorNavigation, navigateTutorAfterDraftSave } from '../lib/tutor-draft-navigation.ts'
import {
  getTutorOnboardingActionKey,
  getTutorOnboardingResumeStep,
  tryBeginTutorApplicationSubmission,
} from '../lib/tutor-onboarding-submission.ts'
import { getTutorApplicationFieldIssues, tutorApplicationSchema } from '../lib/tutor-application-schema.ts'
import { getRoleDashboardHref } from '../lib/role-navigation.ts'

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

test('tutor profile checklist requires availability and a reviewed qualification document', () => {
  const completeProfile = {
    name: 'Taylor Tutor',
    mobilePhone: '+12025550123',
    headline: 'Experienced mathematics tutor',
    bio: 'I help learners build confidence through clear explanations and practical exercises.',
    city: 'Springfield',
    qualifications: 'BSc Mathematics',
    yearsExperience: 5,
    hourlyFee: '30',
    demoFee: '10',
    teachingMode: 'online',
    preferredTeachingLocation: 'Remote',
    languagesKnown: ['English'],
    teachingDescription: 'Lessons are adapted to each learner through regular feedback and practice.',
    skillCount: 1,
    hasAvailability: true,
    hasVerifiedEmail: true,
    hasCertificate: true,
  }
  const complete = getTutorProfileChecklist(completeProfile)
  assert.equal(complete.percent, 100)

  const incomplete = getTutorProfileChecklist({
    ...completeProfile,
    hasAvailability: false,
    hasCertificate: false,
  })

  test('tutor review and submission share strict field validation without client-owned publication state', () => {
    const completeApplication = {
      name: 'Taylor Tutor',
      mobilePhone: '+12025550123',
      headline: 'Experienced mathematics tutor',
      bio: 'I help learners build confidence through clear explanations and practical exercises.',
      city: 'Springfield',
      qualifications: 'BSc Mathematics',
      yearsExperience: 5,
      hourlyFee: 30,
      demoFee: 10,
      teachingMode: 'online',
      preferredTeachingLocation: 'Remote',
      languagesKnown: ['English'],
      teachingDescription: 'Lessons are adapted to each learner through regular feedback and practice.',
      skills: [{ name: 'Mathematics', category: 'academic' }],
    }

    assert.equal(tutorApplicationSchema.safeParse(completeApplication).success, true)
    assert.equal(tutorApplicationSchema.safeParse({
      ...completeApplication,
      profilePublished: false,
    }).success, false)

    const incomplete = tutorApplicationSchema.safeParse({ ...completeApplication, city: '' })
    assert.equal(incomplete.success, false)
    if (!incomplete.success) {
      assert.deepEqual(getTutorApplicationFieldIssues(incomplete.error).map(({ field, step }) => ({ field, step })), [
        { field: 'Location', step: 1 },
      ])
    }
  })

  assert.equal(incomplete.percent, 50)
  assert.equal(incomplete.items.find((item) => item.id === 'availability')?.complete, false)
  assert.equal(incomplete.items.find((item) => item.id === 'certificate')?.complete, false)
})

test('tutor draft saves are serialized and flush the latest value', async () => {
  const saved = []
  let releaseFirstSave
  let firstSaveStarted
  const firstStarted = new Promise((resolve) => { firstSaveStarted = resolve })
  const firstSaveGate = new Promise((resolve) => { releaseFirstSave = resolve })
  const queue = createTutorDraftSaveQueue(async (value) => {
    saved.push(value)
    if (value === 'first') {
      firstSaveStarted()
      await firstSaveGate
    }
  }, () => {})

  queue.schedule('first')
  const firstFlush = queue.flush()
  await firstStarted
  queue.schedule('latest')
  releaseFirstSave()

  assert.equal(await firstFlush, true)
  assert.deepEqual(saved, ['first', 'latest'])
  assert.equal(queue.hasPending, false)
})

test('failed tutor draft saves remain pending and succeed on retry', async () => {
  const states = []
  let attempts = 0
  const queue = createTutorDraftSaveQueue(async () => {
    attempts += 1
    if (attempts === 1) throw new Error('Temporary network failure')
  }, (state, error) => states.push({ state, error }))

  queue.schedule({ city: 'Springfield' })
  assert.equal(await queue.flush(), false)
  assert.equal(queue.hasPending, true)
  assert.equal(await queue.flush(), true)
  assert.equal(queue.hasPending, false)
  assert.deepEqual(states.filter(({ state }) => state === 'error'), [
    { state: 'error', error: 'Temporary network failure' },
  ])
})

test('tutor notification templates include action status and safely escape administrator remarks', () => {
  const message = renderTutorNotification(
    'changes_requested',
    '<Taylor & Co>',
    { reason: '<script>alert("no")</script>' },
  )

  assert.match(message.subject, /Changes requested/)
  assert.match(message.text, /Status: Changes Requested/)
  assert.match(message.text, /<script>alert\("no"\)<\/script>/)
  assert.match(message.html, /&lt;Taylor &amp; Co&gt;/)
  assert.match(message.html, /&lt;script&gt;alert\(&quot;no&quot;\)&lt;\/script&gt;/)
  assert.doesNotMatch(message.html, /<script>/)
})

test('onboarding retries keep duplicate identity inserts idempotent', async () => {
  const source = await readFile(new URL('../lib/onboarding.ts', import.meta.url), 'utf8')
  assert.equal((source.match(/\.onConflictDoNothing\(\)/g) ?? []).length, 4)
})

test('welcome email failure is logged and does not reject registration flow', async () => {
  const warnings = []
  await requestWelcomeEmailBestEffort(async () => new Response(null, { status: 503 }), {
    warn: (...args) => warnings.push(args),
  })
  await requestWelcomeEmailBestEffort(async () => { throw new TypeError('offline') }, {
    warn: (...args) => warnings.push(args),
  })
  let requestAborted = false
  await requestWelcomeEmailBestEffort((_input, init) => {
    init.signal.addEventListener('abort', () => { requestAborted = true })
    return new Promise(() => {})
  }, {
    warn: (...args) => warnings.push(args),
  }, 1)
  assert.equal(warnings.length, 3)
  assert.equal(warnings[0][1].status, 503)
  assert.equal(warnings[1][1].error, 'TypeError')
  assert.equal(warnings[2][1].error, 'TimeoutError')
  assert.equal(requestAborted, true)
})

test('sign-in retries onboarding before navigation and signup sends welcome only after onboarding', async () => {
  const source = await readFile(new URL('../components/auth/auth-form.tsx', import.meta.url), 'utf8')
  const onboardingIndex = source.indexOf("const onboarding = await fetch('/api/onboarding'")
  const welcomeIndex = source.indexOf('await requestWelcomeEmailBestEffort()', onboardingIndex)
  const navigationIndex = source.indexOf('router.push(authenticatedRole', onboardingIndex)

  assert.ok(onboardingIndex >= 0)
  assert.ok(source.includes('JSON.stringify(isSignUp ? { role } : {})'))
  assert.ok(source.includes('if (isSignUp || recoveredOnboarding)'))
  assert.ok(welcomeIndex > onboardingIndex)
  assert.ok(navigationIndex > welcomeIndex)
  assert.match(source, /router\.push\(authenticatedRole === 'tutor' \? '\/tutor' : '\/dashboard'\)/)
})

test('tutor onboarding requires email verification and retains a required mobile field without mobile OTP calls', async () => {
  const source = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  assert.match(source, /name="mobilePhone"[\s\S]*required/)
  assert.match(source, /api\/tutor\/email\/send/)
  assert.match(source, /api\/tutor\/email\/verify/)
  assert.match(source, /navigateTo\('\/tutor'\)/)
  assert.match(source, /Once it is approved, you can publish it from your tutor dashboard/)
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
  assert.match(sendRoute, /providerStatus === 403/)
  assert.match(sendRoute, /sender setup and email-sending permissions/)
  assert.match(sendRoute, /getEmailProviderConfiguration/)
  assert.match(sendRoute, /sendEmail\(emailConfiguration\.config/)
  assert.doesNotMatch(sendRoute, /api\.resend\.com\/emails/)
  assert.match(sendRoute, /retryAfterSeconds,[\s\S]*status: 503/)
  const onboardingUi = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  assert.match(onboardingUi, /result\?\.retryAfterSeconds[\s\S]*setResendAvailableAt/)
  assert.match(verifyRoute, /attempts >= 5/)
  assert.match(verifyRoute, /verifiedAt: now, otpHash: null/)
})

test('tutor publication visibility still requires approval and publication', async () => {
  const source = await readFile(new URL('../lib/tutor-visibility.ts', import.meta.url), 'utf8')
  const editor = await readFile(new URL('../components/dashboard/tutor-profile-editor.tsx', import.meta.url), 'utf8')
  const profileRoute = await readFile(new URL('../app/api/tutor/profile/route.ts', import.meta.url), 'utf8')
  const draftRoute = await readFile(new URL('../app/api/tutor/profile/draft/route.ts', import.meta.url), 'utf8')
  assert.match(source, /verificationStatus, 'approved'/)
  assert.match(source, /profilePublished, true/)
  assert.match(editor, /Select this option and save to publish your profile in learner search/)
  assert.match(editor, /requiresReviewSubmission \? 'Submit for Review'/)
  assert.match(editor, /submitForReview: requiresReviewSubmission/)
  assert.match(profileRoute, /materialProfileChange && submitForReview === true/)
  assert.match(profileRoute, /Explicitly submit material tutor profile changes/)
  assert.match(profileRoute, /eventType: 'application_submitted'/)
  assert.match(draftRoute, /'draft', 'rejected', 'resubmission_required'/)
  assert.doesNotMatch(draftRoute, /verificationStatus:\s*'pending'/)
  assert.match(draftRoute, /hourlyFee: z\.number\(\)[\s\S]*\.nullable\(\)\.optional\(\)/)
  assert.match(draftRoute, /regex\(\/\^\\\+\[1-9\]\\d\{7,14\}\$\/\)/)
  assert.doesNotMatch(draftRoute, /eventType:\s*'application_submitted'/)
})

test('tutor onboarding autosaves drafts and flushes before step changes and navigation', async () => {
  const onboarding = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  const provider = await readFile(new URL('../components/dashboard/tutor-draft-provider.tsx', import.meta.url), 'utf8')
  const navigation = await readFile(new URL('../components/dashboard/portal-navigation.tsx', import.meta.url), 'utf8')
  const signOut = await readFile(new URL('../components/dashboard/sign-out-button.tsx', import.meta.url), 'utf8')
  const styles = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8')

  assert.match(onboarding, /setTimeout\([\s\S]*800/)
  assert.match(onboarding, /registerDraftSaver\(flushDraft\)/)
  assert.match(onboarding, /await flushDraft\(\)/)
  assert.match(onboarding, /mobile number is incomplete and has not been saved yet/)
  assert.match(onboarding, /beforeunload/)
  assert.match(onboarding, /Personal Information', 'Teaching Information', 'Qualification', 'Review & Submit/)
  assert.doesNotMatch(onboarding, /editor-field-grid|sm:col-span-2|lucide-react/)
  assert.match(styles, /\.tutor-onboarding-layout \{ display: grid; grid-template-columns: 13\.5rem minmax\(0, 1fr\)/)
  assert.match(styles, /\.onboarding-fields \{ display: grid; grid-template-columns: minmax\(0, 1fr\)/)
  assert.match(provider, /document\.addEventListener\('click', handleClick, true\)/)
  assert.match(provider, /navigation\.addEventListener\('navigate', handleNavigate\)/)
  assert.match(provider, /setNavigationError\(navigationErrorMessage\)/)
  assert.match(provider, /registerDraftSaver: \(saver: TutorDraftSaver\) => \(\) => void/)
  assert.match(navigation, /role === 'tutor'[\s\S]*TutorDraftAwareLink/)
  assert.match(signOut, /role === 'tutor' && !await flushDraft\(\)/)
})

test('draft save failure blocks navigation and a successful flush permits it', async () => {
  let navigationCount = 0
  assert.equal(await flushBeforeTutorNavigation(async () => false, () => navigationCount++), false)
  assert.equal(navigationCount, 0)
  assert.equal(await flushBeforeTutorNavigation(async () => true, () => navigationCount++), true)
  assert.equal(navigationCount, 1)
})

test('programmatic tutor navigation waits for a successful draft flush and stays put on failure', async () => {
  let navigations = 0
  const failed = await navigateTutorAfterDraftSave(async () => false, () => { navigations += 1 })
  assert.equal(failed, false)
  assert.equal(navigations, 0)

  const succeeded = await navigateTutorAfterDraftSave(async () => true, () => { navigations += 1 })
  assert.equal(succeeded, true)
  assert.equal(navigations, 1)
})

test('tutor submission requires the final stage and an explicit confirmation, with a synchronous duplicate lock', async () => {
  const continueKey = getTutorOnboardingActionKey('continue', 3)
  const submitKey = getTutorOnboardingActionKey('submit', 4)
  assert.notEqual(continueKey, submitKey)

  const lock = { current: false }
  const state = { step: 4, profileReady: true, confirmed: false, busy: false }
  assert.equal(tryBeginTutorApplicationSubmission(lock, state), false)
  assert.equal(tryBeginTutorApplicationSubmission(lock, { ...state, step: 3, confirmed: true }), false)
  assert.equal(lock.current, false)
  assert.equal(tryBeginTutorApplicationSubmission(lock, { ...state, confirmed: true }), true)
  assert.equal(tryBeginTutorApplicationSubmission(lock, { ...state, confirmed: true }), false)

  const onboarding = await readFile(new URL('../components/dashboard/tutor-onboarding.tsx', import.meta.url), 'utf8')
  assert.match(onboarding, /key=\{getTutorOnboardingActionKey\('continue', step\)\} type="button"/)
  assert.match(onboarding, /onClick=\{\(event\) => void continueToNextStep\(event\.currentTarget\.form\)\}/)
  assert.match(onboarding, /key=\{getTutorOnboardingActionKey\('submit', step\)\} type="button"/)
  assert.match(onboarding, /role="dialog" aria-modal="true"/)
  assert.match(onboarding, /Confirm Submit for Review/)
  assert.match(onboarding, /confirmed: submissionConfirmationRef\.current/)
  assert.match(onboarding, /submissionInFlightRef\.current = false/)
  assert.doesNotMatch(onboarding, /<Button[^>]*type="submit"/)
})

test('tutor onboarding resumes at review when a valid hourly rate is zero', () => {
  assert.equal(getTutorOnboardingResumeStep('A Tutor', {
    mobilePhone: '+919876543210',
    bio: 'A'.repeat(40),
    city: 'Pune',
    qualifications: 'BSc Mathematics',
    headline: 'Experienced math tutor',
    teachingMode: 'online',
    preferredTeachingLocation: 'Online',
    languagesKnown: ['English'],
    hourlyFee: '0',
    demoFee: '0',
    teachingDescription: 'A'.repeat(40),
    emailVerifiedAt: new Date(),
  }, [{ name: 'Mathematics', category: 'academic' }], [{ status: 'pending' }]), 4)
})

test('notification retries permit safe temporary failures and avoid ambiguous stale sends', async () => {
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'gmail',
    reason: 'provider-rejected',
    providerStatus: 450,
  }, 1), true)
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'gmail',
    reason: 'timeout',
  }, 1), false)
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'gmail',
    reason: 'transport-error',
    retryable: true,
  }, 1), true)
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'resend',
    reason: 'timeout',
  }, 1), true)
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'resend',
    reason: 'provider-rejected',
    providerStatus: 400,
  }, 1), false)
  assert.equal(isRetryableTutorNotificationFailure({
    provider: 'resend',
    reason: 'timeout',
  }, 5), false)

  const now = Date.now()
  assert.equal(isStaleTutorNotification('sending', new Date(now - 3 * 60_000), now), true)
  assert.equal(isStaleTutorNotification('sending', new Date(now - 30_000), now), false)
  assert.equal(isStaleTutorNotification('sent', new Date(now - 3 * 60_000), now), false)

  const outbox = await readFile(new URL('../lib/email/tutor-notification-outbox.ts', import.meta.url), 'utf8')
  const deliveryList = await readFile(new URL('../app/api/admin/tutor-notifications/route.ts', import.meta.url), 'utf8')
  const adminUi = await readFile(new URL('../components/admin/tutor-notification-deliveries.tsx', import.meta.url), 'utf8')
  assert.match(outbox, /eq\(tutorNotificationDeliveries\.status, 'sending'\)[\s\S]*lt\(tutorNotificationDeliveries\.updatedAt, staleBefore\)/)
  assert.match(outbox, /lastError: 'delivery-interrupted-review-required'/)
  assert.match(outbox, /retryable: false/)
  assert.match(deliveryList, /eq\(tutorNotificationDeliveries\.status, 'sending'\)[\s\S]*lt\(tutorNotificationDeliveries\.updatedAt, staleBefore\)/)
  assert.match(adminUi, /Recover delivery/)
  assert.match(adminUi, /No email was resent/)
})

test('learner logo destination is role-aware and dashboard views reject unknown slugs', async () => {
  assert.equal(getRoleDashboardHref('learner'), '/learner')
  assert.equal(getRoleDashboardHref('tutor'), '/tutor')
  assert.equal(getRoleDashboardHref('admin'), '/admin')
  const handoff = await readFile(new URL('../components/auth/tutor-account-handoff.tsx', import.meta.url), 'utf8')
  assert.match(handoff, /href=\{getRoleDashboardHref\('learner'\)\}/)

  for (const [route, workspace] of [
    ['../app/admin/[view]/page.tsx', '../components/dashboard/admin-workspace.tsx'],
    ['../app/learner/[view]/page.tsx', '../components/dashboard/learner-workspace.tsx'],
    ['../app/tutor/[view]/page.tsx', '../components/dashboard/tutor-workspace.tsx'],
  ]) {
    const routeSource = await readFile(new URL(route, import.meta.url), 'utf8')
    const workspaceSource = await readFile(new URL(workspace, import.meta.url), 'utf8')
    assert.match(routeSource, /notFound\(\)/)
    assert.match(workspaceSource, /if \(!view\) notFound\(\)/)
    assert.doesNotMatch(workspaceSource, /availableViews\.find\([\s\S]*\?\? 'overview'/)
  }
})

test('Inter is configured centrally and page headings remain responsive', async () => {
  const layout = await readFile(new URL('../app/layout.tsx', import.meta.url), 'utf8')
  const styles = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8')
  const button = await readFile(new URL('../components/ui/button.tsx', import.meta.url), 'utf8')
  const card = await readFile(new URL('../components/ui/card.tsx', import.meta.url), 'utf8')
  const landing = await readFile(new URL('../components/landing/landing-page.tsx', import.meta.url), 'utf8')
  assert.match(layout, /from 'next\/font\/google'/)
  assert.match(layout, /Inter\(/)
  assert.match(layout, /display: 'swap'/)
  assert.match(layout, /inter\.variable/)
  assert.match(styles, /font-family: var\(--font-inter\), Inter, ui-sans-serif/)
  assert.doesNotMatch(styles, /Geist|Georgia|font-family:\s*serif/)
  assert.match(styles, /\.portal-page-heading h1[^\n]*font-size: clamp\(1\.875rem, 3vw, 2\.25rem\)/)
  assert.match(styles, /\.directory-hero \.section-title \{ font-size: clamp\(1\.875rem, 3vw, 2\.25rem\); \}/)
  assert.equal((landing.match(/<h1\b/g) ?? []).length, 1)
  assert.match(styles, /:is\(input:not\(\[type="checkbox"\]\)[^\n]*textarea, select\) \{ border-radius: var\(--control-radius\); \}/)
  assert.doesNotMatch(styles, /:is\([^\n]*button,|:is\([^\n]*\.dashboard-panel/)
  assert.doesNotMatch(button, /control-radius/)
  assert.doesNotMatch(card, /control-radius/)
})

test('certificate upload failures are exposed as errors rather than success notices', async () => {
  const source = await readFile(new URL('../components/dashboard/certificate-uploader.tsx', import.meta.url), 'utf8')
  assert.match(source, /setNoticeError\(true\)/)
  assert.match(source, /role=\{noticeError \? 'alert' : 'status'\}/)
  assert.match(source, /className=\{noticeError \? 'form-error' : 'form-feedback'\}/)
})

test('learner profile edits are learner-only and persist existing profile fields', async () => {
  const route = await readFile(new URL('../app/api/learner/profile/route.ts', import.meta.url), 'utf8')
  const dashboard = await readFile(new URL('../app/learner/page.tsx', import.meta.url), 'utf8')
  const workspace = await readFile(new URL('../components/dashboard/learner-workspace.tsx', import.meta.url), 'utf8')
  const editor = await readFile(new URL('../components/dashboard/learner-profile-editor.tsx', import.meta.url), 'utf8')
  assert.match(route, /requestHasRole\(request, 'learner'\)/)
  assert.match(route, /onConflictDoUpdate/)
  assert.match(route, /learnerProfiles\.userId/)
  assert.match(dashboard, /<LearnerWorkspace/)
  assert.match(workspace, /<LearnerProfileEditor profile=/)
  assert.match(editor, /fetch\('\/api\/learner\/profile'/)
  assert.match(editor, /learningGoals/)
  assert.match(editor, /preferredMode/)
})

test('tutor search applies category and subject filters to exact matches while relaxing preference filters for related results', async () => {
  const source = await readFile(new URL('../app/tutors/page.tsx', import.meta.url), 'utf8')
  assert.match(source, /\.where\(and\(\.\.\.conditions, \.\.\.topicConditions, \.\.\.preferenceConditions\)\)/)
  assert.match(source, /\.where\(and\(\.\.\.conditions, \.\.\.topicConditions\)\)/)
})

test('public landing sections have dedicated routes linked from the shared navigation', async () => {
  const landing = await readFile(new URL('../components/landing/landing-page.tsx', import.meta.url), 'utf8')
  const header = await readFile(new URL('../components/layout/site-header.tsx', import.meta.url), 'utf8')
  const subjectsPage = await readFile(new URL('../app/subjects/page.tsx', import.meta.url), 'utf8')
  const howItWorksPage = await readFile(new URL('../app/how-it-works/page.tsx', import.meta.url), 'utf8')
  const teachPage = await readFile(new URL('../app/teach/page.tsx', import.meta.url), 'utf8')

  assert.match(landing, /<main><HeroSection \/><\/main>/)
  assert.doesNotMatch(landing, /<SubjectsSection \/><HowItWorksSection/)
  assert.match(header, /href: '\/subjects'/)
  assert.match(header, /href: '\/how-it-works'/)
  assert.match(header, /href: '\/teach'/)
  assert.match(subjectsPage, /<SubjectsSection \/>/)
  assert.match(howItWorksPage, /<HowItWorksSection \/>/)
  assert.match(teachPage, /<TutorInviteSection \/>/)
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

test('contact submissions use a safe shared rate-limit key in staging and require a valid production IP', () => {
  assert.equal(getContactRateLimitIp('development', null), 'development')
  assert.equal(getContactRateLimitIp('test', 'spoofed'), 'development')
  assert.equal(getContactRateLimitIp('production', ' 203.0.113.7 '), '203.0.113.7')
  assert.equal(getContactRateLimitIp('production', 'not-an-ip'), null)
  assert.equal(getContactRateLimitIp('production', null), null)
})

test('successful demo and report submissions reset captured forms after the request', async () => {
  const source = await readFile(new URL('../components/tutors/tutor-actions.tsx', import.meta.url), 'utf8')
  const demoStart = source.indexOf('async function requestDemo')
  const reportStart = source.indexOf('async function submitReport')
  const learnerGuard = source.indexOf('if (!isLearner)')
  const demoFlow = source.slice(demoStart, reportStart)
  const reportFlow = source.slice(reportStart, learnerGuard)

  for (const flow of [demoFlow, reportFlow]) {
    assert.match(flow, /const form = event\.currentTarget/)
    assert.match(flow, /form\.reset\(\)/)
    assert.doesNotMatch(flow, /event\.currentTarget\.reset\(\)/)
  }
})

test('opening a conversation marks only the current participant’s unread messages read', async () => {
  const route = await readFile(new URL('../app/api/messages/route.ts', import.meta.url), 'utf8')
  const thread = await readFile(new URL('../components/dashboard/message-thread.tsx', import.meta.url), 'utf8')
  const messagePage = await readFile(new URL('../app/messages/[bookingId]/page.tsx', import.meta.url), 'utf8')
  const tutorWorkspace = await readFile(new URL('../components/dashboard/tutor-workspace.tsx', import.meta.url), 'utf8')

  assert.match(route, /export async function PATCH/)
  assert.match(route, /eq\(messages\.recipientId, currentUser\.id\)/)
  assert.match(route, /isNull\(messages\.readAt\)/)
  assert.match(thread, /method: 'PATCH'/)
  assert.match(messagePage, /currentUser\.role === 'tutor' \? '\/tutor\/bookings' : '\/learner\/bookings'/)
  assert.match(tutorWorkspace, /view === 'bookings'/)
})
