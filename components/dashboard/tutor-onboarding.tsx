'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, Check, LoaderCircle, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SignOutButton } from '@/components/dashboard/sign-out-button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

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

type Certificate = { id: string; fileName: string; status: string }

export function TutorOnboarding({
  name,
  email,
  profile,
  skills,
  certificates,
}: {
  name: string
  email: string
  profile: OnboardingProfile | null
  skills: { name: string; category: string }[]
  certificates: Certificate[]
}) {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [phone, setPhone] = useState(profile?.mobilePhone ?? '')
  const [verified, setVerified] = useState(Boolean(profile?.emailVerifiedAt))
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [resendAvailableAt, setResendAvailableAt] = useState(0)
  const [resendSeconds, setResendSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [certificateCount, setCertificateCount] = useState(
    certificates.filter((certificate) => ['pending', 'approved'].includes(certificate.status)).length,
  )
  const [fullName, setFullName] = useState(name)
  const [subject, setSubject] = useState(skills[0]?.name ?? '')
  const [category, setCategory] = useState(skills[0]?.category ?? 'academic')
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
      if (endpoint.includes('certificates')) setCertificateCount((count) => count + 1)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Could not upload the file.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!verified) {
      setError('Verify your registered email before submitting your application.')
      setStep(1)
      return
    }
    if (!certificateCount) {
      setError('Upload a qualification certificate before submission.')
      setStep(3)
      return
    }
    const languageList = languages.split(',').map((item) => item.trim()).filter(Boolean)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/tutor/application/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fullName.trim(),
          mobilePhone: phone.trim(),
          headline,
          bio,
          city,
          qualifications,
          yearsExperience: Number(yearsExperience),
          hourlyFee: Number(hourlyFee),
          demoFee: Number(demoFee),
          teachingMode,
          preferredTeachingLocation: preferredLocation,
          languagesKnown: languageList,
          teachingDescription,
          skills: [{ name: subject.trim(), category }],
          profilePublished: false,
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not submit your application.')
      setSubmitted(true)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not submit your application.')
    } finally {
      setBusy(false)
    }
  }

  function continueToNextStep(form: HTMLFormElement | null) {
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
    setStep((current) => current + 1)
  }

  if (submitted) {
    return (
      <main className="mx-auto max-w-3xl p-6 md:p-10">
        <section className="dashboard-panel text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-green-100 text-green-700"><BadgeCheck aria-hidden="true" /></span>
          <p className="section-kicker mt-5">Application submitted</p>
          <h1>Your Tutor Profile Has Been Submitted!</h1>
          <p className="mt-3 text-muted-foreground">Your profile is under review. Once it is approved, you can publish it from your tutor dashboard to make it visible to learners.</p>
          <Button type="button" className="mt-6 rounded-full" onClick={() => router.push('/tutor')}>Go to Tutor Dashboard</Button>
        </section>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl p-4 md:p-8">
      <div className="portal-page-heading">
        <div><p className="section-kicker">Tutor onboarding</p><h1>Let&apos;s Build Your Tutor Profile</h1><p>Show learners what you can teach and why they should learn from you.</p></div>
        <SignOutButton redirectTo="/sign-in" />
      </div>
      <ol className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {['Personal information', 'Teaching information', 'Qualification', 'Review'].map((label, index) => (
          <li key={label} className={`rounded-xl border p-3 text-sm ${step === index + 1 ? 'border-primary bg-muted' : ''}`}>
            <span className="mr-2 inline-flex size-6 items-center justify-center rounded-full bg-background text-xs">{step > index + 1 ? <Check aria-hidden="true" /> : index + 1}</span>{label}
          </li>
        ))}
      </ol>

      <form onSubmit={submit} className="dashboard-panel">
        {step === 1 && (
          <div className="editor-field-grid">
            <label className="form-field"><span>Full Name</span><Input name="name" value={fullName} onChange={(event) => setFullName(event.target.value)} minLength={2} maxLength={80} required /></label>
            <label className="form-field"><span>Email Address</span><Input name="email" type="email" defaultValue={email} readOnly /></label>
            <label className="form-field"><span>Mobile Number</span><Input name="mobilePhone" value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" inputMode="tel" pattern="^\+[1-9][0-9]{7,14}$" title="Enter an international number such as +919876543210." placeholder="+919876543210" required /></label>
            <label className="form-field"><span>Location</span><Input name="city" value={city} onChange={(event) => setCity(event.target.value)} required /></label>
            <label className="form-field sm:col-span-2"><span>Short Introduction / Bio</span><Textarea name="bio" value={bio} onChange={(event) => setBio(event.target.value)} minLength={40} maxLength={2000} rows={5} required /></label>
            <label className="form-field sm:col-span-2"><span>Profile Photograph</span><Input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => event.target.files?.[0] && void uploadFile(event.target.files[0], '/api/tutor/profile/photo')} /></label>
            {verified ? <p className="form-feedback flex items-center gap-2"><BadgeCheck aria-hidden="true" /> Email address verified</p> : (
              <div className="sm:col-span-2 flex flex-wrap items-end gap-3">
                <Button type="button" variant="outline" disabled={busy || resendSeconds > 0} onClick={sendOtp}>{otpSent ? resendSeconds > 0 ? `Resend code (${resendSeconds}s)` : 'Resend code' : resendSeconds > 0 ? `Wait ${resendSeconds}s` : 'Send email code'}</Button>
                {otpSent && <><label className="form-field"><span>Enter email code</span><Input value={otp} onChange={(event) => setOtp(event.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label><Button type="button" disabled={busy || !/^\d{6}$/.test(otp)} onClick={verifyOtp}>Verify Email</Button></>}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="editor-field-grid">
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
            <label className="form-field sm:col-span-2"><span>Teaching Description</span><Textarea name="teachingDescription" value={teachingDescription} onChange={(event) => setTeachingDescription(event.target.value)} minLength={40} maxLength={2000} rows={5} required /></label>
          </div>
        )}

        {step === 3 && (
          <section>
            <p className="section-kicker">Verify Your Teaching Qualification</p>
            <h2>Upload qualification certificate</h2>
            <p className="text-muted-foreground">Upload a certificate or document that demonstrates your qualification to teach the selected subject or skill.</p>
            <label className="form-field mt-5"><span>Certificate (PDF, JPG or PNG, maximum 4 MB)</span><Input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => event.target.files?.[0] && void uploadFile(event.target.files[0], '/api/tutor/certificates')} /></label>
            {certificateCount > 0 ? <p className="form-feedback mt-3"><BadgeCheck aria-hidden="true" /> {certificateCount} qualification document(s) uploaded</p> : null}
          </section>
        )}

        {step === 4 && (
          <section>
            <h2>Review and Submit</h2>
            <p className="text-muted-foreground">Confirm your details below. Email verification: {verified ? 'Verified' : 'Not verified'}. Certificates uploaded: {certificateCount}</p>
          </section>
        )}

        {error && <p role="alert" className="form-error mt-5">{error}</p>}
        <div className="mt-6 flex justify-between gap-3">
          <Button type="button" variant="outline" disabled={step === 1 || busy} onClick={() => setStep((current) => current - 1)}>Back</Button>
          {step < 4 ? (
            <Button type="button" disabled={busy} onClick={(event) => continueToNextStep(event.currentTarget.form)}>Continue</Button>
          ) : (
            <Button type="submit" disabled={busy}><Upload data-icon="inline-start" aria-hidden="true" />{busy ? 'Submitting…' : 'Submit for Verification'}</Button>
          )}
        </div>
      </form>
    </main>
  )
}
