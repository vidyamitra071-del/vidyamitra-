'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, LoaderCircle, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

type Booking = {
  id: string
  otherName: string
  status: string
  scheduledAt: Date | null
  demoFee: string
}

export function BookingManager({ bookings, role }: { bookings: Booking[]; role: 'learner' | 'tutor' }) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState('')
  const [notice, setNotice] = useState('')
  async function updateBooking(id: string, action: string) {
    setPendingId(id)
    setNotice('')
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update this demo.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update this demo.')
    } finally {
      setPendingId('')
    }
  }

  if (!bookings.length) return <div className="dashboard-empty"><CalendarDays aria-hidden="true" /><p>No demo sessions yet. When a learner and tutor make a plan, it will show up here.</p></div>
  return (
    <div className="booking-list">
      {bookings.map((booking) => (
        <article className="booking-row" key={booking.id}>
          <div className="booking-date"><CalendarDays aria-hidden="true" /><span>{booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Time to be agreed'}</span></div>
          <div className="booking-person"><strong>{booking.otherName}</strong><span>{booking.status === 'requested' ? 'Proposed demo fee' : 'Agreed demo fee'} · ₹{Number(booking.demoFee).toLocaleString('en-IN')}</span><small>Payment arranged directly outside VidyaMitra</small></div>
          <span className={`status-pill status-${booking.status}`}>{booking.status.replaceAll('_', ' ')}</span>
          <div className="booking-actions">
            {role === 'tutor' && booking.status === 'requested' && <><Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'confirm')}>Accept fee &amp; confirm</Button><Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'cancel')}>Decline</Button></>}
            {role === 'tutor' && booking.status === 'confirmed' && <Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'complete')}>Mark demo complete</Button>}
            {role === 'learner' && ['requested', 'confirmed'].includes(booking.status) && <Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'cancel')}>Cancel</Button>}
            {role === 'learner' && booking.status === 'completed' && <><Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'continue')}>Continue learning</Button><Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'decline')}>Not right now</Button></>}
            {['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status) && <Link href={`/messages/${encodeURIComponent(booking.id)}`} className="message-link"><MessageCircle aria-hidden="true" /> Messages</Link>}
            {pendingId === booking.id && <LoaderCircle className="animate-spin" aria-label="Updating demo" />}
          </div>
        </article>
      ))}
      {notice && <p role="alert" className="form-error">{notice}</p>}
    </div>
  )
}
