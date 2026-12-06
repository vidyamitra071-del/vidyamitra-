'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, LoaderCircle, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BookingContact } from '@/components/dashboard/booking-contact'

type Booking = {
  id: string
  otherName: string
  status: string
  scheduledAt: Date | string | null
  demoFee: string
}

export function BookingManager({ bookings, role }: { bookings: Booking[]; role: 'learner' | 'tutor' }) {
  const router = useRouter()
  const [items, setItems] = useState(bookings)
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [pendingId, setPendingId] = useState('')
  const [notice, setNotice] = useState('')

  const loadBookings = useCallback(async (nextPage = page, nextFilter = filter) => {
    setLoading(true)
    setNotice('')
    try {
      const params = new URLSearchParams({ page: String(nextPage), status: nextFilter })
      const response = await fetch(`/api/bookings?${params}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load booking history.')
      setItems(result.bookings)
      setTotal(result.total)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not load booking history.')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  useEffect(() => {
    void loadBookings(page, filter)
  }, [filter, loadBookings, page])

  async function updateBooking(id: string, action: string) {
    setPendingId(id)
    setNotice('')
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update this demo.')
      await loadBookings()
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update this demo.')
    } finally {
      setPendingId('')
    }
  }

  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <label className="form-field min-w-48">
          <span>Filter booking history</span>
          <select className="select-control" value={filter} onChange={(event) => {
            const nextFilter = event.target.value
            setFilter(nextFilter)
            setPage(1)
          }}>
            <option value="all">All statuses</option>
            <option value="requested">Requested</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled / declined</option>
            <option value="continued">Continued</option>
            <option value="not_continued">Not continued</option>
          </select>
        </label>
        <span className="text-sm text-muted-foreground">{total} total bookings</span>
      </div>
      <div className="booking-list">
      {items.map((booking) => (
        <article className="booking-row" key={booking.id}>
          <div className="booking-date"><CalendarDays aria-hidden="true" /><span>{booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Time to be agreed'}</span></div>
          <div className="booking-person"><strong>{booking.otherName}</strong><span>{booking.status === 'requested' ? 'Proposed demo fee' : 'Agreed demo fee'} · ₹{Number(booking.demoFee).toLocaleString('en-IN')}</span><small>Payment arranged directly outside VidyaMitra</small></div>
          <span className={`status-pill status-${booking.status}`}>{booking.status.replaceAll('_', ' ')}</span>
          <div className="booking-actions">
            {role === 'tutor' && booking.status === 'requested' && <><Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'confirm')}>Accept fee &amp; confirm</Button><Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'decline')}>Decline</Button></>}
            {role === 'tutor' && booking.status === 'confirmed' && <Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'complete')}>Mark demo complete</Button>}
            {role === 'learner' && ['requested', 'confirmed'].includes(booking.status) && <Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'cancel')}>Cancel</Button>}
            {role === 'learner' && booking.status === 'completed' && <><Button size="sm" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'continue')}>Continue learning</Button><Button size="sm" variant="outline" disabled={pendingId === booking.id} onClick={() => updateBooking(booking.id, 'decline')}>Not right now</Button></>}
            {['confirmed', 'completed', 'continued', 'not_continued'].includes(booking.status) && <Link href={`/messages/${encodeURIComponent(booking.id)}`} className="message-link"><MessageCircle aria-hidden="true" /> Messages</Link>}
            {role === 'learner' && ['confirmed', 'completed', 'continued'].includes(booking.status) && <BookingContact bookingId={booking.id} />}
            {pendingId === booking.id && <LoaderCircle className="animate-spin" aria-label="Updating demo" />}
          </div>
        </article>
      ))}
      {!loading && items.length === 0 && <div className="dashboard-empty"><CalendarDays aria-hidden="true" /><p>{filter !== 'all' ? 'No bookings match this status.' : role === 'tutor' ? 'New demo requests from learners will appear here.' : 'No demo sessions yet. When you request a demo with a tutor, it will show up here.'}</p></div>}
      {loading && items.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Loading booking history…</p>}
      </div>
      {pageCount > 1 && <div className="mt-4 flex items-center justify-between text-sm">
        <span>Page {page} of {pageCount}</span>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <Button type="button" size="sm" variant="outline" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </div>
      </div>}
      {notice && <p role="alert" className="form-error mt-3">{notice}</p>}
    </div>
  )
}
