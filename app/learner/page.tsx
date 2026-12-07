import Link from 'next/link'
import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { ArrowRight, BookOpen, CalendarDays, Heart, MessageCircle, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PortalLayout } from '@/components/dashboard/portal-layout'
import { BookingManager } from '@/components/dashboard/booking-manager'
import { LearnerProfileEditor } from '@/components/dashboard/learner-profile-editor'
import { SessionManager } from '@/components/dashboard/session-manager'
import { requireRole } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { demoBookings, learnerProfiles, messages, profiles, tutorFavorites, tutorProfiles } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export default async function LearnerDashboard() {
  const learner = await requireRole('learner')
  const [bookings, continuedBookings, favorites, unreadRows, learnerProfileRows] = await Promise.all([
    db.select({ id: demoBookings.id, otherName: profiles.name, status: demoBookings.status, scheduledAt: demoBookings.scheduledAt, demoFee: demoBookings.demoFee })
      .from(demoBookings).innerJoin(profiles, eq(profiles.id, demoBookings.tutorId)).where(eq(demoBookings.learnerId, learner.id)).orderBy(desc(demoBookings.createdAt)).limit(8),
    db.select({ id: demoBookings.id, otherName: profiles.name }).from(demoBookings)
      .innerJoin(profiles, eq(profiles.id, demoBookings.tutorId))
      .where(and(eq(demoBookings.learnerId, learner.id), eq(demoBookings.status, 'continued')))
      .orderBy(desc(demoBookings.updatedAt)).limit(100),
    db.select({ id: tutorProfiles.userId, name: profiles.name, headline: tutorProfiles.headline }).from(tutorFavorites)
      .innerJoin(tutorProfiles, eq(tutorProfiles.userId, tutorFavorites.tutorId)).innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
      .where(eq(tutorFavorites.learnerId, learner.id)).orderBy(desc(tutorFavorites.createdAt)).limit(6),
    db.select({ total: count() }).from(messages).where(and(eq(messages.recipientId, learner.id), isNull(messages.readAt))),
    db.select({
      city: learnerProfiles.city,
      learningGoals: learnerProfiles.learningGoals,
      interests: learnerProfiles.interests,
      preferredMode: learnerProfiles.preferredMode,
    }).from(learnerProfiles).where(eq(learnerProfiles.userId, learner.id)).limit(1),
  ])
  const unread = unreadRows[0]?.total ?? 0
  const learnerProfile = learnerProfileRows[0] ?? {
    city: null,
    learningGoals: null,
    interests: [],
    preferredMode: 'online',
  }

  return <PortalLayout role="learner" name={learner.name.split(' ')[0]}>
    <div className="portal-page-heading"><div><p className="section-kicker">Your learning space</p><h1>Keep your curiosity moving.</h1><p>Small steps count. Here&apos;s where your learning journey stands.</p></div><Link href="/tutors" className="portal-primary-link"><Search aria-hidden="true" /> Find a tutor</Link></div>
    <section className="dashboard-panel flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="section-kicker">Ready to teach?</p>
        <h2 className="text-xl font-semibold">Build a tutor profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">Tutor profiles use a separate account, with a profile and credentials you can submit for Admin review.</p>
      </div>
      <Link href="/sign-up?role=tutor" className="portal-primary-link"><BookOpen aria-hidden="true" /> Create tutor account</Link>
    </section>
    <LearnerProfileEditor profile={{
      city: learnerProfile.city ?? '',
      learningGoals: learnerProfile.learningGoals ?? '',
      interests: learnerProfile.interests,
      preferredMode: learnerProfile.preferredMode === 'offline' || learnerProfile.preferredMode === 'both'
        ? learnerProfile.preferredMode
        : 'online',
    }} />
    <section aria-label="Your learning at a glance" className="dashboard-stats">
      <article className="dashboard-stat"><span className="stat-icon stat-lavender"><CalendarDays aria-hidden="true" /></span><div><span>Demo sessions</span><strong>{bookings.length}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-peach"><Heart aria-hidden="true" /></span><div><span>Saved tutors</span><strong>{favorites.length}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-green"><MessageCircle aria-hidden="true" /></span><div><span>Unread messages</span><strong>{unread}</strong></div></article>
    </section>
    <section id="bookings" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Your next conversations</p><h2>Demo sessions</h2></div><Badge variant="outline">{bookings.length} recent</Badge></div><BookingManager bookings={bookings} role="learner" /></section>
    <SessionManager role="learner" continuedBookings={continuedBookings} />
    <section id="saved" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Your shortlist</p><h2>Tutors you&apos;ve saved</h2></div><Link href="/tutors" className="text-link">Explore more <ArrowRight aria-hidden="true" /></Link></div>
      {favorites.length ? <div className="saved-tutor-grid">{favorites.map((tutor) => <Link key={tutor.id} href={`/tutors/${encodeURIComponent(tutor.id)}`} className="saved-tutor-card"><span className="saved-tutor-icon"><BookOpen aria-hidden="true" /></span><span><strong>{tutor.name}</strong><small>{tutor.headline || 'View tutor profile'}</small></span><ArrowRight aria-hidden="true" /></Link>)}</div> : <div className="dashboard-empty"><Heart aria-hidden="true" /><p>Your shortlist is a good place to keep the tutors who feel like a fit.</p><Link href="/tutors" className="text-link">Browse tutors <span aria-hidden="true">→</span></Link></div>}
    </section>
  </PortalLayout>
}
