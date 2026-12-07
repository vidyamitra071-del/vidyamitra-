import Link from 'next/link'
import { redirect } from 'next/navigation'
import { and, desc, eq } from 'drizzle-orm'
import { BookOpen, CalendarDays, FileCheck2, UserRound } from 'lucide-react'
import { TutorAccountHandoff } from '@/components/auth/tutor-account-handoff'
import { Badge as UiBadge } from '@/components/ui/badge'
import { PortalLayout } from '@/components/dashboard/portal-layout'
import { TutorProfileEditor } from '@/components/dashboard/tutor-profile-editor'
import { AvailabilityEditor } from '@/components/dashboard/availability-editor'
import { CertificateUploader } from '@/components/dashboard/certificate-uploader'
import { TutorPhotoUploader } from '@/components/dashboard/tutor-photo-uploader'
import { TutorOnboarding } from '@/components/dashboard/tutor-onboarding'
import { BookingManager } from '@/components/dashboard/booking-manager'
import { SessionManager } from '@/components/dashboard/session-manager'
import { getActiveUser } from '@/lib/auth-server'
import { hashTutorEmail } from '@/lib/auth/tutor-email-otp'
import { initializeOnboardingProfile } from '@/lib/onboarding'
import { db } from '@/lib/db'
import { demoBookings, profiles, tutorAvailability, tutorCertificates, tutorEmailVerifications, tutorProfiles, tutorSkills, tutorUnavailableDates } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export default async function TutorDashboard() {
  const tutor = await getActiveUser()
  if (!tutor) redirect('/sign-in')
  if (tutor.role === 'learner') return <TutorAccountHandoff />
  if (tutor.role === 'admin') redirect('/admin')

  const [profileRows, skills, slots, unavailableDates, certificates, bookings, continuedBookings, emailVerificationRows] = await Promise.all([
    db.select().from(tutorProfiles).where(eq(tutorProfiles.userId, tutor.id)).limit(1),
    db.select({ name: tutorSkills.name, category: tutorSkills.category }).from(tutorSkills).where(eq(tutorSkills.tutorId, tutor.id)),
    db.select({ weekday: tutorAvailability.weekday, startTime: tutorAvailability.startTime, endTime: tutorAvailability.endTime }).from(tutorAvailability).where(eq(tutorAvailability.tutorId, tutor.id)).orderBy(tutorAvailability.weekday, tutorAvailability.startTime),
    db.select({ date: tutorUnavailableDates.date, reason: tutorUnavailableDates.reason }).from(tutorUnavailableDates).where(eq(tutorUnavailableDates.tutorId, tutor.id)),
    db.select({ id: tutorCertificates.id, fileName: tutorCertificates.fileName, status: tutorCertificates.status, rejectionReason: tutorCertificates.rejectionReason, submittedAt: tutorCertificates.submittedAt }).from(tutorCertificates).where(eq(tutorCertificates.tutorId, tutor.id)).orderBy(desc(tutorCertificates.submittedAt)),
    db.select({ id: demoBookings.id, otherName: profiles.name, status: demoBookings.status, scheduledAt: demoBookings.scheduledAt, demoFee: demoBookings.demoFee }).from(demoBookings).innerJoin(profiles, eq(profiles.id, demoBookings.learnerId)).where(eq(demoBookings.tutorId, tutor.id)).orderBy(desc(demoBookings.createdAt)).limit(10),
    db.select({ id: demoBookings.id, otherName: profiles.name }).from(demoBookings)
      .innerJoin(profiles, eq(profiles.id, demoBookings.learnerId))
      .where(and(eq(demoBookings.tutorId, tutor.id), eq(demoBookings.status, 'continued')))
      .orderBy(desc(demoBookings.updatedAt)).limit(100),
    db.select({ emailHash: tutorEmailVerifications.emailHash, verifiedAt: tutorEmailVerifications.verifiedAt }).from(tutorEmailVerifications)
      .where(eq(tutorEmailVerifications.userId, tutor.id)).limit(1),
  ])
  const profile = profileRows[0] ?? null
  if (!profile) {
    await initializeOnboardingProfile(tutor.id, 'tutor')
    redirect('/tutor')
  }
  const published = Boolean(profile?.profilePublished)
  const verificationStatus = profile?.verificationStatus ?? 'pending'
  const verificationLabel = {
    draft: 'Draft',
    pending: 'Pending verification',
    approved: 'Approved',
    rejected: 'Rejected',
    resubmission_required: 'Resubmission required',
  }[verificationStatus]

  if (verificationStatus === 'draft' || verificationStatus === 'rejected' || verificationStatus === 'resubmission_required') {
    return (
      <TutorOnboarding
        name={tutor.name}
        email={tutor.email}
        profile={profile ? {
          headline: profile.headline,
          bio: profile.bio,
          city: profile.city,
          qualifications: profile.qualifications,
          yearsExperience: profile.yearsExperience,
          hourlyFee: profile.hourlyFee,
          demoFee: profile.demoFee,
          mobilePhone: profile.mobilePhone,
          emailVerifiedAt: emailVerificationRows[0]?.emailHash === hashTutorEmail(tutor.email)
            ? emailVerificationRows[0]?.verifiedAt ?? null
            : null,
          teachingMode: profile.teachingMode,
          preferredTeachingLocation: profile.preferredTeachingLocation,
          languagesKnown: profile.languagesKnown,
          teachingDescription: profile.teachingDescription,
          profilePhotoPath: profile.profilePhotoPath,
        } : null}
        skills={skills}
        certificates={certificates.map((certificate) => ({
          id: certificate.id,
          fileName: certificate.fileName,
          status: certificate.status,
        }))}
      />
    )
  }

  return <PortalLayout role="tutor" name={tutor.name.split(' ')[0]}>
    <div className="portal-page-heading">
      <div><p className="section-kicker">Your teaching space</p><h1>Make room for great learning.</h1><p>Build a thoughtful profile, choose your availability and meet learners at your pace.</p></div>
      <div className="flex flex-wrap items-center gap-3">
        <UiBadge variant={published ? 'default' : 'outline'}>{published ? 'Profile live' : 'Profile in progress'}</UiBadge>
        <Link href="#profile-editor" className="portal-primary-link">
          <BookOpen aria-hidden="true" />{profile ? 'Edit your profile' : 'Build your tutor profile'}
        </Link>
      </div>
    </div>
    <section className="dashboard-panel" aria-labelledby="verification-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Tutor application</p>
          <h2 id="verification-heading">Verification status</h2>
        </div>
        <UiBadge variant={verificationStatus === 'approved' ? 'default' : 'outline'}>{verificationLabel}</UiBadge>
      </div>
      {profile?.verificationReason && (
        <p role="status" className="form-feedback">{profile.verificationReason}</p>
      )}
      {verificationStatus === 'pending' ? (
        <p className="text-sm text-muted-foreground">Your application is hidden from learner search while it is under review.</p>
      ) : (
        <p className="text-sm text-muted-foreground">Your profile can appear in learner search once it is complete, active, and published.</p>
      )}
    </section>
    <section className="dashboard-stats">
      <article className="dashboard-stat"><span className="stat-icon stat-lavender"><UserRound aria-hidden="true" /></span><div><span>Profile status</span><strong className="stat-small-value">{published ? 'Published' : 'Draft'}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-peach"><CalendarDays aria-hidden="true" /></span><div><span>Demo requests</span><strong>{bookings.filter((item) => item.status === 'requested').length}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-green"><FileCheck2 aria-hidden="true" /></span><div><span>Credentials</span><strong>{certificates.length}</strong></div></article>
    </section>
    <section id="profile-editor" className="dashboard-panel">
      <div className="dashboard-panel-heading"><div><p className="section-kicker">Tell your story</p><h2>{profile ? 'Your tutor profile' : 'Create your tutor profile'}</h2><p>Share your teaching experience, subjects, location and rates. Save your profile to submit it for Admin review.</p></div><BookOpen aria-hidden="true" /></div>
      <TutorProfileEditor profile={profile ? {
      headline: profile.headline,
      bio: profile.bio,
      city: profile.city,
      qualifications: profile.qualifications,
      yearsExperience: profile.yearsExperience,
      hourlyFee: profile.hourlyFee,
      demoFee: profile.demoFee,
      contactPhone: profile.contactPhone,
      contactWhatsapp: profile.contactWhatsapp,
      shareContact: profile.shareContact,
      profilePublished: profile.profilePublished,
      skills,
      } : null} verificationStatus={verificationStatus} />
    </section>
    <section className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Your public identity</p><h2>Profile photo</h2></div></div><TutorPhotoUploader tutorId={tutor.id} name={tutor.name} hasPhoto={Boolean(profile?.profilePhotoPath)} /></section>
    <section id="certificates" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Shared privately</p><h2>Academic credentials</h2><p>Upload credentials for Admin review. If you do not have an approved certificate, your approved academic profile is marked demo-first.</p></div></div><CertificateUploader tutorId={tutor.id} certificates={certificates} /></section>
    <section id="availability" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Set a rhythm that works</p><h2>Availability</h2></div></div><AvailabilityEditor initialSlots={slots.map((slot) => ({ ...slot, weekday: Number(slot.weekday) }))} initialUnavailableDates={unavailableDates.map((item) => ({ date: item.date, reason: item.reason ?? '' }))} /></section>
    <section id="bookings" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Learners are ready to meet you</p><h2>Demo requests</h2></div></div><BookingManager bookings={bookings} role="tutor" /></section>
    <SessionManager role="tutor" continuedBookings={continuedBookings} />
  </PortalLayout>
}
