'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useTutorDraftPersistence } from '@/components/dashboard/tutor-draft-provider'
import { TutorDraftAwareLink } from '@/components/dashboard/tutor-draft-aware-link'
import { createTutorDraftSaveQueue, type TutorDraftSaveState } from '@/lib/tutor-draft-save-queue'
import { getTutorApplicationFieldIssues, tutorApplicationSchema } from '@/lib/tutor-application-schema'
import {
  getTutorOnboardingActionKey,
  getTutorOnboardingResumeStep,
  tryBeginTutorApplicationSubmission,
} from '@/lib/tutor-onboarding-submission'

type OnboardingProfile = {
  headline: string | null
  bio: string | null
  city: string | null
  qualifications: string | null
  yearsExperience: number
  hourlyFee: string | null
  demoFee: string | null
  mobilePhone: string | null
  emailVerifiedAt: string | Date | null
  teachingMode: string | null
  preferredTeachingLocation: string | null
  languagesKnown: string[]
  teachingDescription: string | null
  profilePhotoPath: string | null
}

type Certificate = {
  id: string
  fileName: string
  status: string
  rejectionReason: string | null
  submittedAt: string | Date
}

type TutorDraftData = {
  name: string
  mobilePhone?: string
  headline: string
  bio: string
  city: string
  qualifications: string
  yearsExperience: number
  hourlyFee: number | null
  demoFee: number | null
  teachingMode: string
  preferredTeachingLocation: string
  languagesKnown: string[]
  teachingDescription: string
  skills?: { name: string; category: string }[]
}

export function TutorOnboarding({
  name,
  email,
  tutorId,
  profile,
  skills,
  certificates,
  availabilityCount,
}: {
  name: string
  email: string
  tutorId: string
  profile: OnboardingProfile | null
  skills: { name: string; category: string }[]
  certificates: Certificate[]
  availabilityCount: number
}) {
  const { registerDraftSaver, navigateTo } = useTutorDraftPersistence()
  const [step, setStep] = useState(() => getTutorOnboardingResumeStep(name, profile, skills, certificates))
  const [phone, setPhone] = useState(profile?.mobilePhone ?? '')
  const [verified, setVerified] = useState(Boolean(profile?.emailVerifiedAt))
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(0)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draftNotice, setDraftNotice] = useState('')
  const [draftState, setDraftState] = useState<TutorDraftSaveState>('saved')
  const [draftError, setDraftError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [showSubmitConfirmation, setShowSubmitConfirmation] = useState(false)
  const [notificationStatus, setNotificationStatus] = useState<'sent' | 'failed' | 'unavailable' | null>(null)
  const [notificationRetryable, setNotificationRetryable] = useState(false)
  const submissionInFlightRef = useRef(false)
  const submissionConfirmationRef = useRef(false)
  const [fullName, setFullName] = useState(name)
  const [subject, setSubject] = useState(skills[0]?.name ?? '')
  const [category, setCategory] = useState(skills[0]?.category ?? 'academic')
  const [additionalSkills] = useState(() => skills.slice(1))
  const [teachingMode, setTeachingMode] = useState(profile?.teachingMode ?? 'online')
  const [languages, setLanguages] = useState(profile?.languagesKnown.join(', ') ?? '')
  const [city, setCity] = useState(profile?.city ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [qualifications, setQualifications] = useState(profile?.qualifications ?? '')
  const [headline, setHeadline] = useState(profile?.headline ?? '')
  const [yearsExperience, setYearsExperience] = useState(profile?.yearsExperience ?? 0)
  const [hourlyFee, setHourlyFee] = useState(profile?.hourlyFee ?? '')
  const [demoFee, setDemoFee] = useState(profile?.demoFee ?? '0')
  const [preferredLocation, setPreferredLocation] = useState(profile?.preferredTeachingLocation ?? '')
  const [teachingDescription, setTeachingDescription] = useState(profile?.teachingDescription ?? '')
  const languagesKnown = useMemo(
    () => languages.split(',').map((item) => item.trim()).filter(Boolean),
    [languages],
  )
  const skillsToSave = useMemo(
    () => [
      ...(subject.trim() ? [{ name: subject.trim(), category }] : []),
      ...additionalSkills,
    ],
    [additionalSkills, category, subject],
  )
  const applicationPayload = useMemo(() => ({
    name: fullName.trim(),
    mobilePhone: phone.trim(),
    headline,
    bio,
    city,
    qualifications,
    yearsExperience: Number(yearsExperience),
    hourlyFee: hourlyFee.trim() ? Number(hourlyFee) : undefined,
    demoFee: demoFee.trim() ? Number(demoFee) : undefined,
    teachingMode,
    preferredTeachingLocation: preferredLocation,
    languagesKnown,
    teachingDescription,
    skills: skillsToSave,
  }), [
    bio,
    city,
    demoFee,
    fullName,
    headline,
    hourlyFee,
    languagesKnown,
    phone,
    preferredLocation,
    qualifications,
    skillsToSave,
    teachingDescription,
    teachingMode,
    yearsExperience,
  ])
  const [certificateItems, setCertificateItems] = useState(certificates)
  const [serverValidation, setServerValidation] = useState<{
    serialized: string
    issues: ReturnType<typeof getTutorApplicationFieldIssues>
  } | null>(null)
  const serializedApplication = JSON.stringify(applicationPayload)
  const certificateCount = certificateItems.filter((certificate) => ['pending', 'approved'].includes(certificate.status)).length
  const draftSnapshot = useMemo<TutorDraftData>(() => ({
    name: fullName.trim(),
    ...((!phone.trim() || /^\+[1-9]\d{7,14}$/.test(phone.trim()))
      ? { mobilePhone: phone.trim() }
      : {}),
    headline,
    bio,
    city,
    qualifications,
    yearsExperience: Number(yearsExperience),
    hourlyFee: hourlyFee.trim() ? Number(hourlyFee) : null,
    demoFee: demoFee.trim() ? Number(demoFee) : null,
    teachingMode,
    preferredTeachingLocation: preferredLocation,
    languagesKnown,
    teachingDescription,
    skills: skillsToSave.length ? skillsToSave : undefined,
  }), [
    bio,
    city,
    demoFee,
    fullName,
    headline,
    hourlyFee,
    languagesKnown,
    phone,
    preferredLocation,
    qualifications,
    skillsToSave,
    teachingDescription,
    teachingMode,
    yearsExperience,
  ])
  const draftSnapshotRef = useRef(draftSnapshot)
  draftSnapshotRef.current = draftSnapshot
  const phoneIncompleteRef = useRef(false)
  phoneIncompleteRef.current = Boolean(phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phone.trim()))
  const initialDraftSnapshot = useRef(JSON.stringify(draftSnapshot))
  const lastScheduledDraft = useRef(initialDraftSnapshot.current)
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const firstDraftEffect = useRef(true)
  const draftQueueRef = useRef<ReturnType<typeof createTutorDraftSaveQueue<TutorDraftData>> | null>(null)

  if (!draftQueueRef.current) {
    draftQueueRef.current = createTutorDraftSaveQueue<TutorDraftData>(
      async (value) => {
        const response = await fetch('/api/tutor/profile/draft', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(value),
        })
        const result = await response.json().catch(() => null)
        if (!response.ok) throw new Error(result?.error || 'Could not save your draft.')
      },
      (state, message) => {
        setDraftState(state)
        setDraftError(state === 'error' ? message || 'Could not save your draft.' : '')
      },
    )
  }
  const draftQueue = draftQueueRef.current

  const flushDraft = useCallback(async () => {
    const snapshot = draftSnapshotRef.current
    const serialized = JSON.stringify(snapshot)
    if (serialized !== lastScheduledDraft.current) {
      draftQueue.schedule(snapshot)
      lastScheduledDraft.current = serialized
    }
    if (draftTimer.current) {
      clearTimeout(draftTimer.current)
      draftTimer.current = null
    }
    try {
      const saved = await draftQueue.flush()
      if (!saved) return false
      if (phoneIncompleteRef.current) {
        setDraftState('error')
        setDraftError('Finish or clear the mobile number before leaving so it can be saved.')
        return false
      }
      return true
    } catch (saveError) {
      setDraftState('error')
      setDraftError(saveError instanceof Error ? saveError.message : 'Could not save your draft.')
      return false
    }
  }, [draftQueue])

  useEffect(() => {
    return registerDraftSaver(flushDraft)
  }, [flushDraft, registerDraftSaver])

  useEffect(() => {
    if (firstDraftEffect.current) {
      firstDraftEffect.current = false
      return
    }
    const snapshot = draftSnapshotRef.current
    const serialized = JSON.stringify(snapshot)
    if (serialized === lastScheduledDraft.current) return

    draftQueue.schedule(snapshot)
    lastScheduledDraft.current = serialized
    const timer = setTimeout(() => {
      if (draftTimer.current === timer) draftTimer.current = null
      void draftQueue.flush()
    }, 800)
    draftTimer.current = timer

    return () => {
      clearTimeout(timer)
      if (draftTimer.current === timer) draftTimer.current = null
    }
  }, [draftQueue, draftSnapshot])

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!draftQueue.hasPending && !draftTimer.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [draftQueue])

  useEffect(() => {
    if (!resendAvailableAt) {
      setResendSeconds(0)
      return
    }

    const updateCountdown = () => {
      setResendSeconds(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)))
    }
    updateCountdown()
    const interval = setInterval(updateCountdown, 1000)
    return () => clearInterval(interval)
  }, [resendAvailableAt])

  async function sendOtp() {
    setBusy(true)
    setError('')
    setVerified(false)
    try {
      const response = await fetch('/api/tutor/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const result = await response.json().catch(() => null)
      if (Number.isSafeInteger(result?.retryAfterSeconds)) {
        setResendAvailableAt(Date.now() + result.retryAfterSeconds * 1000)
        if (result?.otpPendingForRequestedPhone) setOtpSent(true)
      }
      if (!response.ok) {
        // Clear the old code only when the server confirms delivery failure
        // invalidated it; cooldown/configuration errors may leave it usable.
        if (result?.otpInvalidated === true) {
          setOtpSent(false)
          setOtp('')
        }
        throw new Error(result?.error || 'Could not send the OTP.')
      }
      if (result?.verified) {
        setVerified(true)
        setOtpSent(false)
        return
      }
      setOtp('')
      setOtpSent(true)
      setResendAvailableAt(Date.now() + 60_000)
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Could not send the OTP.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyOtp() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/tutor/email/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not verify the OTP.')
      setVerified(true)
      setOtpSent(false)
      setOtp('')
      setResendAvailableAt(0)
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : 'Could not verify the OTP.')
    } finally {
      setBusy(false)
    }
  }

  async function uploadFile(file: File, endpoint: string) {
    if (endpoint.includes('certificates') && !verified) {
      setError('Verify your registered email before uploading a qualification certificate.')
      return
    }
    setBusy(true)
    setError('')
    const form = new FormData()
    form.append('file', file)
    try {
      const response = await fetch(endpoint, { method: 'POST', body: form })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not upload the file.')
      if (endpoint.includes('certificates')) {
        if (
          typeof result?.id !== 'string'
          || typeof result?.status !== 'string'
          || typeof result?.fileName !== 'string'
        ) {
          throw new Error('The certificate was uploaded, but its saved details could not be confirmed. Refresh the page to check its status.')
        }
        setCertificateItems((items) => [{
          id: result.id,
          fileName: result.fileName,
          status: result.status,
          rejectionReason: null,
          submittedAt: typeof result.submittedAt === 'string' ? result.submittedAt : new Date().toISOString(),
        }, ...items])
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload the file.')
    } finally {
      setBusy(false)
    }
  }

  async function saveDraft() {
    setError('')
    setDraftNotice('')
    const saved = await flushDraft()
    if (saved) {
      setDraftNotice('Draft saved. Your application has not been submitted.')
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    requestSubmitConfirmation(event.currentTarget)
  }

  function requestSubmitConfirmation(form: HTMLFormElement | null) {
    if (step !== 4 || busy || submissionInFlightRef.current) return
    if (form && !form.reportValidity()) return
    if (draftPending) {
      setError('Wait for your draft to finish saving before submitting for review.')
      return
    }
    if (!profileReady) {
      setError('Complete all required profile details before submitting for review.')
      return
    }
    setError('')
    setShowSubmitConfirmation(true)
  }

  async function submitApplication() {
    if (draftPending) {
      submissionConfirmationRef.current = false
      setShowSubmitConfirmation(false)
      setError('Wait for your draft to finish saving before submitting for review.')
      return
    }
    if (!verified) {
      submissionConfirmationRef.current = false
      setError('Verify your registered email before submitting your application.')
      setShowSubmitConfirmation(false)
      setStep(1)
      return
    }
    if (!certificateCount) {
      submissionConfirmationRef.current = false
      setError('Upload a qualification certificate before submission.')
      setShowSubmitConfirmation(false)
      setStep(3)
      return
    }
    if (!tryBeginTutorApplicationSubmission(submissionInFlightRef, {
      step,
      profileReady,
      confirmed: submissionConfirmationRef.current,
      busy: busy || draftPending,
    })) {
      submissionConfirmationRef.current = false
      return
    }

    submissionConfirmationRef.current = false
    setShowSubmitConfirmation(false)
    setBusy(true)
    setError('')
    try {
      if (!await flushDraft()) return
      const response = await fetch('/api/tutor/application/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(applicationPayload),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        if (Array.isArray(result?.fieldErrors)) {
          setServerValidation({
            serialized: serializedApplication,
            issues: result.fieldErrors,
          })
        }
        throw new Error(result?.error || 'Could not submit your application.')
      }
      setNotificationStatus(result?.notificationStatus === 'sent'
        ? 'sent'
        : result?.notificationStatus === 'failed'
          ? 'failed'
          : 'unavailable')
      setNotificationRetryable(result?.notificationRetryable === true)
      setSubmitted(true)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not submit your application.')
    } finally {
      submissionInFlightRef.current = false
      setBusy(false)
    }
  }

  function confirmSubmission() {
    if (!showSubmitConfirmation || busy || submissionInFlightRef.current) return
    submissionConfirmationRef.current = true
    void submitApplication()
  }

  function cancelSubmissionConfirmation() {
    if (busy) return
    submissionConfirmationRef.current = false
    setShowSubmitConfirmation(false)
  }

  async function continueToNextStep(form: HTMLFormElement | null) {
    if (form && !form.reportValidity()) return
    if (step === 1 && !verified) {
      setError('Verify your registered email before continuing.')
      return
    }
    if (step === 3 && !certificateCount) {
      setError('Upload a qualification certificate before continuing.')
      return
    }
    setError('')
    setBusy(true)
    const saved = await flushDraft()
    setBusy(false)
    if (!saved) return
    setStep((current) => current + 1)
  }

  async function navigateToStage(targetStep: number) {
    if (targetStep < 1 || targetStep >= step || busy) return
    setBusy(true)
    const saved = await flushDraft()
    setBusy(false)
    if (!saved) return
    setError('')
    setStep(targetStep)
  }

  async function returnToPreviousStep() {
    await navigateToStage(step - 1)
  }

  const applicationValidation = tutorApplicationSchema.safeParse(applicationPayload)
  const clientFieldIssues = applicationValidation.success
    ? []
    : getTutorApplicationFieldIssues(applicationValidation.error)
  const currentServerFieldIssues = serverValidation?.serialized === serializedApplication
    ? serverValidation.issues
    : []
  const profileReady =
    applicationValidation.success &&
    verified &&
    certificateCount > 0 &&
    availabilityCount > 0
  const draftPending = draftQueue.hasPending || draftState === 'saving' || draftState === 'unsaved'
  const reviewIssues: { field: string; message: string; step?: number; href?: string }[] = [
    ...(currentServerFieldIssues.length ? currentServerFieldIssues : clientFieldIssues)
      .map((issue) => ({ field: issue.field, message: issue.message, step: issue.step })),
    ...(!verified ? [{ field: 'Registered email', message: 'Verify your registered email address.', step: 1 }] : []),
    ...(certificateCount === 0 ? [{ field: 'Qualification document', message: 'Upload a qualification certificate.', step: 3 }] : []),
    ...(availabilityCount === 0 ? [{ field: 'Teaching availability', message: 'Add at least one availability slot.', href: '/tutor/availability' }] : []),
  ]
  const phoneIncomplete = Boolean(phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phone.trim()))

  if (submitted) {
    return (
      <section className="tutor-onboarding-success">
        <p className="section-kicker">Application submitted</p>
        <h1>Your Tutor Profile Has Been Submitted!</h1>
        <p>Your profile is under review. Once it is approved, you can publish it from your tutor dashboard to make it visible to learners.</p>
        {notificationStatus === 'sent'
          ? <p className="form-feedback">The confirmation message was accepted by the email provider. Check your registered inbox.</p>
          : <p role="status" className="form-error">{notificationRetryable
            ? 'Your application was submitted, but its confirmation email could not be sent. The admin team can retry delivery.'
            : 'Your application was submitted, but email delivery could not be confirmed. Check your inbox before contacting support.'}</p>}
        <Button type="button" onClick={() => void navigateTo('/tutor')}>Go to Tutor Dashboard</Button>
      </section>
    )
  }

  const stageLabels = ['Personal Information', 'Teaching Information', 'Qualification', 'Review & Submit']

  return (
    <div className="tutor-onboarding-layout">
      <aside className="tutor-onboarding-sidebar" aria-label="Tutor profile stages">
        <ol className="onboarding-steps">
          {stageLabels.map((label, index) => {
            const targetStep = index + 1
            const completed = step > targetStep

            return (
              <li key={label}>
                <button
                  type="button"
                  className={`onboarding-step ${step === targetStep ? 'is-current' : ''} ${completed ? 'is-complete' : ''}`}
                  aria-current={step === targetStep ? 'step' : undefined}
                  aria-label={completed ? `Edit ${label}` : label}
                  disabled={!completed || busy}
                  onClick={() => void navigateToStage(targetStep)}
                >
                  <span className="onboarding-step-number">{targetStep}</span>
                  <span>{label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </aside>

      <div className="tutor-onboarding-content">
        <header className="tutor-onboarding-heading">
          <h1>Complete Your Tutor Profile</h1>
          <p>Save your progress as a draft, then submit it for review when every requirement is complete.</p>
        </header>

      <form onSubmit={handleFormSubmit} className="tutor-onboarding-form">
        {step === 1 && (
          <div className="onboarding-fields">
            <label className="form-field"><span>Full Name</span><Input name="name" value={fullName} onChange={(event) => setFullName(event.target.value)} minLength={2} maxLength={80} required /></label>
            <label className="form-field"><span>Email Address</span><Input name="email" type="email" defaultValue={email} readOnly /></label>
            <label className="form-field"><span>Mobile Number</span><Input name="mobilePhone" value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" inputMode="tel" pattern="^\+[1-9][0-9]{7,14}$" title="Enter an international number such as +919876543210." placeholder="+919876543210" required /></label>
            <label className="form-field"><span>Location</span><Input name="city" value={city} onChange={(event) => setCity(event.target.value)} required /></label>
            <label className="form-field"><span>Short Introduction / Bio</span><Textarea name="bio" value={bio} onChange={(event) => setBio(event.target.value)} minLength={40} maxLength={2000} rows={5} required /></label>
            <label className="form-field"><span>Profile Photograph</span><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => event.target.files?.[0] && void uploadFile(event.target.files[0], '/api/tutor/profile/photo')} /></label>
            {verified ? <p className="form-feedback">Email address verified</p> : (
              <div className="onboarding-verification">
                <Button type="button" variant="outline" disabled={busy || resendSeconds > 0} onClick={sendOtp}>{otpSent ? resendSeconds > 0 ? `Resend code (${resendSeconds}s)` : 'Resend code' : resendSeconds > 0 ? `Wait ${resendSeconds}s` : 'Send email code'}</Button>
                {otpSent && <div className="onboarding-otp-row"><label className="form-field"><span>Enter email code</span><Input value={otp} onChange={(event) => setOtp(event.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label><Button type="button" disabled={busy || !/^\d{6}$/.test(otp)} onClick={verifyOtp}>Verify Email</Button></div>}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="onboarding-fields">
            <label className="form-field"><span>Subject / Skill</span><Input name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} required /></label>
            <label className="form-field"><span>Category</span><select name="category" className="select-control" value={category} onChange={(event) => setCategory(event.target.value)}><option value="academic">Academics</option><option value="programming">Programming</option><option value="languages">Languages</option><option value="communication">Communication</option><option value="music">Music</option><option value="sports">Sports</option><option value="arts">Arts</option><option value="other">Other</option></select></label>
            <label className="form-field"><span>Qualification / Educational Background</span><Textarea name="qualifications" value={qualifications} onChange={(event) => setQualifications(event.target.value)} maxLength={2000} required /></label>
            <label className="form-field"><span>Relevant Experience</span><Input name="headline" value={headline} onChange={(event) => setHeadline(event.target.value)} minLength={8} maxLength={120} required /></label>
            <label className="form-field"><span>Years of Teaching Experience</span><Input name="yearsExperience" type="number" min="0" max="60" value={yearsExperience} onChange={(event) => setYearsExperience(Number(event.target.value))} required /></label>
            <label className="form-field"><span>Teaching Mode</span><select className="select-control" value={teachingMode} onChange={(event) => setTeachingMode(event.target.value)}><option value="online">Online</option><option value="offline">Offline</option><option value="both">Both</option></select></label>
            <label className="form-field"><span>Preferred Teaching Location</span><Input name="preferredTeachingLocation" value={preferredLocation} onChange={(event) => setPreferredLocation(event.target.value)} required /></label>
            <label className="form-field"><span>Languages Known</span><Input name="languages" value={languages} onChange={(event) => setLanguages(event.target.value)} placeholder="English, Hindi" required /></label>
            <label className="form-field"><span>Hourly Pricing (₹)</span><Input name="hourlyFee" type="number" min="0" max="100000" value={hourlyFee} onChange={(event) => setHourlyFee(event.target.value)} required /></label>
            <label className="form-field"><span>Demo Fee (₹)</span><Input name="demoFee" type="number" min="0" max="25000" value={demoFee} onChange={(event) => setDemoFee(event.target.value)} required /></label>
            <label className="form-field"><span>Teaching Description</span><Textarea name="teachingDescription" value={teachingDescription} onChange={(event) => setTeachingDescription(event.target.value)} minLength={40} maxLength={2000} rows={5} required /></label>
          </div>
        )}

        {step === 3 && (
          <section className="onboarding-stage-content">
            <h2>Qualification documents</h2>
            <p className="text-muted-foreground">Upload a certificate or document that demonstrates your qualification to teach the selected subject or skill.</p>
            <label className="form-field"><span>Certificate (PDF, JPG or PNG, maximum 4 MB)</span><Input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => event.target.files?.[0] && void uploadFile(event.target.files[0], '/api/tutor/certificates')} /></label>
            <ul className="onboarding-document-list" aria-label="Uploaded qualification documents">
              {certificateItems.length ? certificateItems.map((certificate) => (
                <li key={certificate.id}>
                  <div>
                    <strong>{certificate.fileName}</strong>
                    <span>{certificate.status.replaceAll('_', ' ')}</span>
                    {certificate.rejectionReason && <small>{certificate.rejectionReason}</small>}
                  </div>
                  <a href={`/api/tutor/certificates/${encodeURIComponent(certificate.id)}?tutorId=${encodeURIComponent(tutorId)}`}>View</a>
                </li>
              )) : <li className="text-muted-foreground">No qualification documents uploaded yet.</li>}
            </ul>
          </section>
        )}

        {step === 4 && (
          <div className="onboarding-review">
            {reviewIssues.length > 0 ? (
              <section className="onboarding-review-requirements" aria-labelledby="onboarding-requirements-heading">
                <h2 id="onboarding-requirements-heading">Items to complete</h2>
                <ul>
                  {reviewIssues.map((issue) => (
                    <li key={`${issue.field}-${issue.message}`}>
                      <span><strong>{issue.field}:</strong> {issue.message}</span>
                    </li>
                  ))}
                </ul>
                <div className="onboarding-review-actions">
                  {[...new Set(reviewIssues.flatMap((issue) => issue.step ? [issue.step] : []))].map((targetStep) => (
                    <Button key={targetStep} type="button" size="sm" variant="outline" disabled={busy} onClick={() => void navigateToStage(targetStep)}>
                      Edit {stageLabels[targetStep - 1]}
                    </Button>
                  ))}
                  {reviewIssues.some((issue) => issue.href === '/tutor/availability') && (
                    <TutorDraftAwareLink role="tutor" className="text-link" href="/tutor/availability">Set availability</TutorDraftAwareLink>
                  )}
                </div>
              </section>
            ) : (
              <p className="form-feedback">All required profile details, email verification, availability, and qualification documents are ready.</p>
            )}

            <section className="onboarding-review-section">
              <div className="onboarding-review-section-heading">
                <h2>Personal information</h2>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void navigateToStage(1)}>Edit</Button>
              </div>
              <dl className="onboarding-review-values">
                <div><dt>Full name</dt><dd>{fullName || 'Not provided'}</dd></div>
                <div><dt>Email address</dt><dd>{email}</dd></div>
                <div><dt>Mobile number</dt><dd>{phone || 'Not provided'}</dd></div>
                <div><dt>Location</dt><dd>{city || 'Not provided'}</dd></div>
                <div><dt>Short introduction</dt><dd>{bio || 'Not provided'}</dd></div>
              </dl>
            </section>

            <section className="onboarding-review-section">
              <div className="onboarding-review-section-heading">
                <h2>Teaching information</h2>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void navigateToStage(2)}>Edit</Button>
              </div>
              <dl className="onboarding-review-values">
                <div><dt>Subject and category</dt><dd>{subject || 'Not provided'} · {category}</dd></div>
                <div><dt>Educational background</dt><dd>{qualifications || 'Not provided'}</dd></div>
                <div><dt>Relevant experience</dt><dd>{headline || 'Not provided'}</dd></div>
                <div><dt>Years teaching</dt><dd>{yearsExperience}</dd></div>
                <div><dt>Teaching mode</dt><dd>{teachingMode || 'Not provided'}</dd></div>
                <div><dt>Preferred location</dt><dd>{preferredLocation || 'Not provided'}</dd></div>
                <div><dt>Languages</dt><dd>{languagesKnown.join(', ') || 'Not provided'}</dd></div>
                <div><dt>Hourly price</dt><dd>{hourlyFee ? `₹${hourlyFee}` : 'Not provided'}</dd></div>
                <div><dt>Demo fee</dt><dd>{demoFee ? `₹${demoFee}` : 'Not provided'}</dd></div>
                <div><dt>Teaching description</dt><dd>{teachingDescription || 'Not provided'}</dd></div>
              </dl>
            </section>

            <section className="onboarding-review-section">
              <div className="onboarding-review-section-heading">
                <h2>Qualification and availability</h2>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void navigateToStage(3)}>Documents</Button>
              </div>
              <p>{certificateCount} accepted or pending qualification document(s)</p>
              {availabilityCount > 0
                ? <p>{availabilityCount} availability slot(s) saved</p>
                : <TutorDraftAwareLink role="tutor" className="text-link" href="/tutor/availability">Add teaching availability</TutorDraftAwareLink>}
            </section>
          </div>
        )}

        <p role={phoneIncomplete || draftState === 'error' ? 'alert' : 'status'} aria-live="polite" className={`onboarding-save-state ${phoneIncomplete || draftState === 'error' ? 'is-error' : ''}`}>
          {draftNotice || (phoneIncomplete ? 'Your mobile number is incomplete and has not been saved yet.'
            : draftState === 'saving' ? 'Saving your draft…'
            : draftState === 'unsaved' ? 'Unsaved changes'
              : draftState === 'error' ? draftError
                : 'All changes saved')}
        </p>
        {error && <p role="alert" className="form-error mt-5">{error}</p>}
        <div className="onboarding-actions">
          <div className="onboarding-actions-secondary">
            <Button type="button" variant="outline" disabled={step === 1 || busy} onClick={() => void returnToPreviousStep()}>Back</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void saveDraft()}>
              Save draft
            </Button>
          </div>
          {step < 4 ? (
            <Button key={getTutorOnboardingActionKey('continue', step)} type="button" disabled={busy} onClick={(event) => void continueToNextStep(event.currentTarget.form)}>Continue</Button>
          ) : profileReady ? (
            <Button key={getTutorOnboardingActionKey('submit', step)} type="button" disabled={busy || draftPending || submissionInFlightRef.current} onClick={(event) => requestSubmitConfirmation(event.currentTarget.form)}>Submit for Review</Button>
          ) : null}
        </div>
        {showSubmitConfirmation && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/30 p-4" role="dialog" aria-modal="true" aria-labelledby="submit-review-heading" aria-describedby="submit-review-description">
            <section className="w-full max-w-lg rounded-xl border border-border bg-background p-6 shadow-xl">
              <h2 id="submit-review-heading" className="text-xl font-semibold">Submit for Review</h2>
              <p id="submit-review-description" className="mt-2 text-sm text-muted-foreground">
                This sends your completed tutor profile to the admin team and begins the application review process. Saving a draft alone does not submit your application.
              </p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={cancelSubmissionConfirmation}>Cancel</Button>
                <Button type="button" disabled={busy || draftPending || submissionInFlightRef.current} onClick={confirmSubmission}>
                  {busy ? 'Submitting…' : 'Confirm Submit for Review'}
                </Button>
              </div>
            </section>
          </div>
        )}
      </form>
      </div>
    </div>
  )
}
