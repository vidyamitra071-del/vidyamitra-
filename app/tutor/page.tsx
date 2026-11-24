import { and, desc, eq } from 'drizzle-orm'
import { Badge, BookOpen, CalendarDays, FileCheck2, UserRound } from 'lucide-react'
import { Badge as UiBadge } from '@/components/ui/badge'
import { PortalLayout } from '@/components/dashboard/portal-layout'
import { TutorProfileEditor } from '@/components/dashboard/tutor-profile-editor'
import { AvailabilityEditor } from '@/components/dashboard/availability-editor'
import { CertificateUploader } from '@/components/dashboard/certificate-uploader'
import { BookingManager } from '@/components/dashboard/booking-manager'
import { requireRole } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { demoBookings, profiles, tutorAvailability, tutorCertificates, tutorProfiles, tutorSkills, tutorUnavailableDates } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export default async function TutorDashboard() {
  const tutor = await requireRole('tutor')
  const [profileRows, skills, slots, unavailableDates, certificates, bookings] = await Promise.all([
    db.select().from(tutorProfiles).where(eq(tutorProfiles.userId, tutor.id)).limit(1),
    db.select({ name: tutorSkills.name, category: tutorSkills.category }).from(tutorSkills).where(eq(tutorSkills.tutorId, tutor.id)),
    db.select({ weekday: tutorAvailability.weekday, startTime: tutorAvailability.startTime, endTime: tutorAvailability.endTime }).from(tutorAvailability).where(eq(tutorAvailability.tutorId, tutor.id)).orderBy(tutorAvailability.weekday, tutorAvailability.startTime),
    db.select({ date: tutorUnavailableDates.date, reason: tutorUnavailableDates.reason }).from(tutorUnavailableDates).where(eq(tutorUnavailableDates.tutorId, tutor.id)),
    db.select({ id: tutorCertificates.id, fileName: tutorCertificates.fileName, status: tutorCertificates.status, rejectionReason: tutorCertificates.rejectionReason, submittedAt: tutorCertificates.submittedAt }).from(tutorCertificates).where(eq(tutorCertificates.tutorId, tutor.id)).orderBy(desc(tutorCertificates.submittedAt)),
    db.select({ id: demoBookings.id, otherName: profiles.name, status: demoBookings.status, scheduledAt: demoBookings.scheduledAt, demoFee: demoBookings.demoFee }).from(demoBookings).innerJoin(profiles, eq(profiles.id, demoBookings.learnerId)).where(eq(demoBookings.tutorId, tutor.id)).orderBy(desc(demoBookings.createdAt)).limit(10),
  ])
  const profile = profileRows[0] ?? null
  const published = Boolean(profile?.profilePublished)

  return <PortalLayout role="tutor" name={tutor.name.split(' ')[0]}>
    <div className="portal-page-heading"><div><p className="section-kicker">Your teaching space</p><h1>Make room for great learning.</h1><p>Build a thoughtful profile, choose your availability and meet learners at your pace.</p></div><UiBadge variant={published ? 'default' : 'outline'}>{published ? 'Profile live' : 'Profile in progress'}</UiBadge></div>
    <section className="dashboard-stats">
      <article className="dashboard-stat"><span className="stat-icon stat-lavender"><UserRound aria-hidden="true" /></span><div><span>Profile status</span><strong className="stat-small-value">{published ? 'Published' : 'Draft'}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-peach"><CalendarDays aria-hidden="true" /></span><div><span>Demo requests</span><strong>{bookings.filter((item) => item.status === 'requested').length}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-green"><FileCheck2 aria-hidden="true" /></span><div><span>Credentials</span><strong>{certificates.length}</strong></div></article>
    </section>
    <section className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Learners are ready to meet you</p><h2>Demo requests</h2></div></div><BookingManager bookings={bookings} role="tutor" /></section>
    <section id="profile-editor" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Tell your story</p><h2>Your tutor profile</h2></div><BookOpen aria-hidden="true" /></div><TutorProfileEditor profile={profile ? { ...profile, skills } : null} /></section>
    <section id="availability" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Set a rhythm that works</p><h2>Availability</h2></div></div><AvailabilityEditor initialSlots={slots.map((slot) => ({ ...slot, weekday: Number(slot.weekday) }))} initialUnavailableDates={unavailableDates.map((item) => ({ date: item.date, reason: item.reason ?? '' }))} /></section>
    <section id="certificates" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Shared privately</p><h2>Academic credentials</h2><p>Required for academic tutoring, and visible only to you and authorized admins.</p></div></div><CertificateUploader certificates={certificates} /></section>
  </PortalLayout>
}
