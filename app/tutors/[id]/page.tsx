import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { and, eq } from 'drizzle-orm'
import { ArrowLeft, BadgeCheck, BookOpen, CalendarClock, MapPin, ShieldCheck, Sparkles } from 'lucide-react'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { TutorActions } from '@/components/tutors/tutor-actions'
import { getActiveUser } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { profiles, tutorAvailability, tutorCertificates, tutorFavorites, tutorProfiles, tutorSkills } from '@/lib/db/schema'
import { publicTutorVisibilityConditions } from '@/lib/tutor-visibility'

export const dynamic = 'force-dynamic'

type ProfileProps = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: ProfileProps): Promise<Metadata> {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return { title: 'Tutor profile' }
  const [profile] = await db.select({ name: profiles.name, headline: tutorProfiles.headline })
    .from(tutorProfiles)
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(and(eq(tutorProfiles.userId, id), ...publicTutorVisibilityConditions()))
    .limit(1)
  return { title: profile?.name ?? 'Tutor profile', description: profile?.headline ?? 'Meet a VidyaMitra tutor.' }
}

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export default async function TutorProfilePage({ params }: ProfileProps) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const [tutor] = await db.select({
    id: tutorProfiles.userId,
    name: profiles.name,
    headline: tutorProfiles.headline,
    bio: tutorProfiles.bio,
    city: tutorProfiles.city,
    profilePhotoPath: tutorProfiles.profilePhotoPath,
    yearsExperience: tutorProfiles.yearsExperience,
    hourlyFee: tutorProfiles.hourlyFee,
    demoFee: tutorProfiles.demoFee,
    timezone: tutorProfiles.timezone,
  }).from(tutorProfiles)
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(and(eq(tutorProfiles.userId, id), ...publicTutorVisibilityConditions()))
    .limit(1)
  if (!tutor) notFound()

  const [skills, availability, certificates, currentUser] = await Promise.all([
    db.select({ name: tutorSkills.name, category: tutorSkills.category }).from(tutorSkills).where(eq(tutorSkills.tutorId, id)),
    db.select({ weekday: tutorAvailability.weekday, startTime: tutorAvailability.startTime, endTime: tutorAvailability.endTime }).from(tutorAvailability).where(eq(tutorAvailability.tutorId, id)).orderBy(tutorAvailability.weekday, tutorAvailability.startTime),
    db.select({ id: tutorCertificates.id }).from(tutorCertificates).where(and(eq(tutorCertificates.tutorId, id), eq(tutorCertificates.status, 'approved'))).limit(1),
    getActiveUser(),
  ])
  const isLearner = currentUser?.role === 'learner' && currentUser.id !== id
  const [favorite] = isLearner ? await db.select({ id: tutorFavorites.id }).from(tutorFavorites).where(and(eq(tutorFavorites.learnerId, currentUser.id), eq(tutorFavorites.tutorId, id))).limit(1) : []
  const initials = tutor.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  return (
    <>
      <SiteHeader />
      <main className="tutor-profile-page">
        <div className="tutor-profile-container">
          <Link href="/tutors" className="back-link"><ArrowLeft aria-hidden="true" /> Back to tutors</Link>
          <div className="tutor-profile-grid">
            <article className="tutor-profile-main">
              <header className="profile-hero-card">
                <div className="profile-avatar-xl" aria-hidden="true">
                  {tutor.profilePhotoPath
                    ? <img src={`/api/tutors/${encodeURIComponent(tutor.id)}/photo`} alt="" className="size-full rounded-full object-cover" />
                    : initials}
                </div>
                <div className="profile-identity">
                  <p className="section-kicker">Your potential learning partner</p>
                  <h1>{tutor.name}</h1>
                  <p className="profile-headline">{tutor.headline}</p>
                  <div className="profile-meta">
                    {tutor.city && <span><MapPin aria-hidden="true" />{tutor.city}</span>}
                    <span><BookOpen aria-hidden="true" />{tutor.yearsExperience} {tutor.yearsExperience === 1 ? 'year' : 'years'} teaching</span>
                    {certificates.length > 0 && <Badge variant="outline" className="verified-badge"><BadgeCheck data-icon="inline-start" aria-hidden="true" /> Credentials reviewed</Badge>}
                    {skills.some((skill) => skill.category === 'academic') && certificates.length === 0 && <Badge variant="outline">Demo first · academic credentials not approved</Badge>}
                  </div>
                </div>
              </header>
              <section className="profile-section">
                <p className="section-kicker">A little about how I teach</p>
                <h2>Learning should feel like progress, not pressure.</h2>
                <p className="profile-bio">{tutor.bio}</p>
              </section>
              <section className="profile-section">
                <p className="section-kicker">Areas of focus</p>
                <h2>Let&apos;s learn something together.</h2>
                <div className="mt-4 flex flex-wrap gap-2">{skills.map((skill) => <Badge key={`${skill.category}-${skill.name}`} variant="secondary" className="skill-badge">{skill.name}</Badge>)}</div>
              </section>
              <section className="profile-section availability-section">
                <p className="section-kicker">Weekly availability · {tutor.timezone}</p>
                <h2>Choose a time that works for you.</h2>
                {availability.length ? (
                  <ul className="availability-list">{availability.map((slot) => <li key={`${slot.weekday}-${slot.startTime}`}><span>{weekdays[slot.weekday]}</span><span>{slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}</span></li>)}</ul>
                ) : <p className="text-sm text-muted-foreground">Availability is being updated. Please check back soon.</p>}
              </section>
              <aside className="profile-trust-note"><ShieldCheck aria-hidden="true" /><p><strong>Your trust matters.</strong> Academic certificates are reviewed privately and never shown publicly.</p></aside>
            </article>
            <aside className="tutor-profile-sidebar">
              <div className="profile-rate-card">
                <p className="section-kicker">Clear before you begin</p>
                <div className="rate-row"><span>Hourly rate</span><strong>{tutor.hourlyFee ? `₹${Number(tutor.hourlyFee).toLocaleString('en-IN')}` : 'Ask tutor'}</strong></div>
                <div className="rate-row"><span>Demo fee</span><strong>{tutor.demoFee !== null ? `₹${Number(tutor.demoFee).toLocaleString('en-IN')}` : 'Fee to agree'}</strong></div>
                <div className="profile-fee-note"><Sparkles aria-hidden="true" /><span>The demo is a chance to talk through your goals and see if the fit feels right. Any payment is arranged directly, outside VidyaMitra.</span></div>
              </div>
              {isLearner ? (
                <TutorActions tutorId={tutor.id} isLearner initialFavorited={Boolean(favorite)} demoFee={tutor.demoFee} />
              ) : currentUser?.id === id ? (
                <div className="profile-action-card"><p className="text-sm text-muted-foreground">This is your public tutor profile.</p><Link className="profile-action-link" href="/tutor#profile-editor">Edit your profile <span aria-hidden="true">→</span></Link></div>
              ) : (
                <div className="profile-action-card"><p className="text-sm text-muted-foreground">Sign in with a learner account to save tutors or request a demo.</p><Link href="/sign-in" className="profile-action-link">Sign in to get started <span aria-hidden="true">→</span></Link></div>
              )}
              <div className="profile-sidebar-footer"><CalendarClock aria-hidden="true" /><span>Demo requests are confirmed by the tutor before your calendar is set.</span></div>
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
