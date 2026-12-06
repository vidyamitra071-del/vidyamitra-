'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

type Booking = {
  id: string
  status: string
  scheduledAt: string | null
  demoFee: string
  createdAt: string
  learnerId: string
  learnerName: string
  tutorId: string
  tutorName: string
}
type Session = {
  id: string
  bookingId: string
  status: string
  scheduledAt: string
  learnerId: string
  learnerName: string
  tutorId: string
  tutorName: string
}

export function ActivityMonitor() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadActivity = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/admin/activity?limit=50', { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load booking activity.')
      setBookings(result.bookings)
      setSessions(result.sessions)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load booking activity.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadActivity()
  }, [loadActivity])

  return (
    <section id="activity" className="dashboard-panel" aria-labelledby="activity-monitor-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Platform activity</p>
          <h2 id="activity-monitor-heading">Bookings and sessions</h2>
          <p>Recent demo requests and regular learning sessions. This view does not expose private messages or certificates.</p>
        </div>
        <Button type="button" variant="outline" aria-label="Refresh bookings and sessions" disabled={loading} onClick={() => void loadActivity()}>
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>

      {error && <p role="alert" className="form-error mt-4">{error}</p>}
      {loading && !bookings.length && !sessions.length ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading activity…</p>
      ) : (
        <div className="mt-5 grid gap-6 xl:grid-cols-2">
          <section aria-labelledby="recent-bookings-heading">
            <h3 id="recent-bookings-heading" className="font-semibold">Demo bookings</h3>
            {bookings.length ? (
              <div className="mt-3 divide-y rounded-xl border">
                {bookings.map((booking) => (
                  <article key={booking.id} className="space-y-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{booking.learnerName} → {booking.tutorName}</strong>
                      <Badge variant="outline">{booking.status.replaceAll('_', ' ')}</Badge>
                    </div>
                    <p className="text-muted-foreground">
                      {booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString('en-IN') : 'Time not set'}
                      {' · '}₹{Number(booking.demoFee).toLocaleString('en-IN')}
                    </p>
                    <p className="break-all text-xs text-muted-foreground">Booking ID: {booking.id}</p>
                  </article>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-muted-foreground">No demo bookings found.</p>}
          </section>

          <section aria-labelledby="recent-sessions-heading">
            <h3 id="recent-sessions-heading" className="font-semibold">Regular sessions</h3>
            {sessions.length ? (
              <div className="mt-3 divide-y rounded-xl border">
                {sessions.map((session) => (
                  <article key={session.id} className="space-y-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{session.learnerName} ↔ {session.tutorName}</strong>
                      <Badge variant="outline">{session.status}</Badge>
                    </div>
                    <p className="flex items-center gap-2 text-muted-foreground">
                      <CalendarDays size={14} aria-hidden="true" />
                      {new Date(session.scheduledAt).toLocaleString('en-IN')}
                    </p>
                    <p className="break-all text-xs text-muted-foreground">Session ID: {session.id}</p>
                  </article>
                ))}
              </div>
            ) : <p className="mt-3 text-sm text-muted-foreground">No regular sessions found.</p>}
          </section>
        </div>
      )}
    </section>
  )
}
