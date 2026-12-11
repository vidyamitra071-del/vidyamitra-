export type TutorSubmissionLock = { current: boolean }

type TutorOnboardingResumeProfile = {
  mobilePhone: string | null
  bio: string | null
  city: string | null
  qualifications: string | null
  headline: string | null
  teachingMode: string | null
  preferredTeachingLocation: string | null
  languagesKnown: string[]
  hourlyFee: string | null
  demoFee: string | null
  teachingDescription: string | null
  emailVerifiedAt: string | Date | null
}

export function getTutorOnboardingResumeStep(
  name: string,
  profile: TutorOnboardingResumeProfile | null,
  skills: { name: string; category: string }[],
  certificates: { status: string }[],
) {
  const verified = Boolean(profile?.emailVerifiedAt)
  const phone = profile?.mobilePhone ?? ''
  const personalComplete =
    name.trim().length >= 2 &&
    /^\+[1-9]\d{7,14}$/.test(phone) &&
    Boolean(profile?.city && profile.city.trim().length >= 2) &&
    Boolean(profile?.bio && profile.bio.trim().length >= 40) &&
    verified
  if (!personalComplete) return 1

  const teachingComplete =
    Boolean(profile?.qualifications && profile.qualifications.trim().length >= 2) &&
    Boolean(profile?.headline && profile.headline.trim().length >= 8) &&
    Boolean(profile?.teachingMode) &&
    Boolean(profile?.preferredTeachingLocation && profile.preferredTeachingLocation.trim().length >= 2) &&
    Boolean(profile?.languagesKnown.length) &&
    profile?.hourlyFee !== null && profile?.hourlyFee !== undefined &&
    profile?.demoFee !== null && profile?.demoFee !== undefined &&
    Boolean(profile?.teachingDescription && profile.teachingDescription.trim().length >= 40) &&
    skills.length > 0
  if (!teachingComplete) return 2
  return certificates.some((certificate) => ['pending', 'approved'].includes(certificate.status)) ? 4 : 3
}

export function getTutorOnboardingActionKey(
  action: 'continue' | 'submit',
  step: number,
) {
  return action === 'continue' ? `continue-step-${step}` : `submit-for-review-step-${step}`
}

export function tryBeginTutorApplicationSubmission(
  lock: TutorSubmissionLock,
  state: {
    step: number
    profileReady: boolean
    confirmed: boolean
    busy: boolean
  },
) {
  if (
    lock.current
    || state.step !== 4
    || !state.profileReady
    || !state.confirmed
    || state.busy
  ) return false

  lock.current = true
  return true
}
