import { redirect, notFound } from 'next/navigation'
import { asc, eq, or } from 'drizzle-orm'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { MessageThread } from '@/components/dashboard/message-thread'
import { requireActiveUser } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { demoBookings, messages, profiles } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

type MessagePageProps = { params: Promise<{ bookingId: string }> }

export default async function MessagesPage({ params }: MessagePageProps) {
  const currentUser = await requireActiveUser()
  const { bookingId } = await params
  const [booking] = await db.select({ id: demoBookings.id, learnerId: demoBookings.learnerId, tutorId: demoBookings.tutorId, status: demoBookings.status })
    .from(demoBookings).where(eq(demoBookings.id, bookingId)).limit(1)
  if (!booking || (booking.learnerId !== currentUser.id && booking.tutorId !== currentUser.id)) notFound()
  if (!['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status)) redirect('/dashboard')
  const otherId = booking.learnerId === currentUser.id ? booking.tutorId : booking.learnerId
  const [otherUser, initialMessages] = await Promise.all([
    db.select({ name: profiles.name }).from(profiles).where(eq(profiles.id, otherId)).limit(1),
    db.select({ id: messages.id, senderId: messages.senderId, body: messages.body, createdAt: messages.createdAt }).from(messages)
      .where(eq(messages.bookingId, booking.id)).orderBy(asc(messages.createdAt)).limit(200),
  ])
  const dashboardHref = currentUser.role === 'tutor' ? '/tutor#bookings' : '/learner#bookings'
  return <><SiteHeader /><main className="messages-page"><MessageThread bookingId={booking.id} currentUserId={currentUser.id} otherName={otherUser[0]?.name ?? 'your tutor'} initialMessages={initialMessages} dashboardHref={dashboardHref} /></main><SiteFooter /></>
}
