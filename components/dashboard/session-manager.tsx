'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type ContinuedBooking = { id: string; otherName: string }
type Session = {
  id: string
  bookingId: string
  scheduledAt: string
  status: 'scheduled' | 'completed' | 'cancelled'
}

export function SessionManager({
  role,
  continuedBookings,
}: {
  role: 'learner' | 'tutor'
  continuedBookings: ContinuedBooking[]
}) {
  const [sessions, setSessions] = useState<Session[]>([])
  const [bookingId, setBookingId] = useState(continuedBookings[0]?.id ?? '')
  const [scheduledAt, setScheduledAt] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const bookingNames = useMemo(
    () => new Map(continuedBookings.map((booking) => [booking.id, booking.otherName])),
    [continuedBookings],
  )

  const loadSessions = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/sessions', { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load learning sessions.')
      setSessions(result.sessions)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load learning sessions.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSessions()
  }, [loadSessions])

  async function createSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const time = new Date(scheduledAt)
    if (!bookingId || Number.isNaN(time.getTime()) || time.getTime() <= Date.now()) {
      setError('Choose a continued demo and a future session time.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, scheduledAt: time.toISOString() }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not schedule this session.')
      setNotice('The learning session has been scheduled.')
      setScheduledAt('')
      await loadSessions()
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not schedule this session.')
    } finally {
      setBusy(false)
    }
  }

  async function updateSession(sessionId: string, action: 'complete' | 'cancel') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update this session.')
      setNotice(action === 'complete' ? 'Session marked complete.' : 'Session cancelled.')
      await loadSessions()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update this session.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dashboard-panel" aria-labelledby="regular-sessions-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">{role === 'tutor' ? 'Plan your teaching sessions' : 'Keep learning together'}</p>
          <h2 id="regular-sessions-heading">Regular sessions</h2>
          <p>{role === 'tutor'
            ? 'Schedule follow-up lessons with learners after a demo is continued.'
            : 'Schedule follow-up sessions with your tutor after a demo is continued.'}</p>
        </div>
        <CalendarClock aria-hidden="true" />
      </div>

      {continuedBookings.length > 0 && (
        <form onSubmit={createSession} className="mt-4 grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_minmax(12rem,1fr)_auto] sm:items-end">
          <label className="form-field" htmlFor={`${role}-session-booking`}>
            <span>{role === 'tutor' ? 'Teaching with' : 'Learning with'}</span>
            <select id={`${role}-session-booking`} className="select-control" value={bookingId} onChange={(event) => setBookingId(event.target.value)}>
              {continuedBookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.otherName}</option>)}
            </select>
          </label>
          <label className="form-field" htmlFor={`${role}-session-time`}>
            <span>Session date and time</span>
            <Input id={`${role}-session-time`} type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} required />
          </label>
          <Button type="submit" disabled={busy || !bookingId}>
            {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : null}
            Schedule session
          </Button>
        </form>
      )}
      {!continuedBookings.length && (
        <p className="mt-4 text-sm text-muted-foreground">
          {role === 'tutor'
            ? 'A learner must continue a completed demo before you can schedule regular lessons.'
            : 'Continue a completed demo to schedule regular sessions with your tutor.'}
        </p>
      )}

      {error && <p role="alert" className="form-error mt-4">{error}</p>}
      {notice && <p role="status" className="form-feedback mt-4">{notice}</p>}
      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading sessions…</p>
      ) : sessions.length ? (
        <div className="mt-4 divide-y rounded-xl border">
          {sessions.map((session) => (
            <article key={session.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <strong className="block">{bookingNames.get(session.bookingId) ?? 'Learning partner'}</strong>
                <time className="text-sm text-muted-foreground" dateTime={session.scheduledAt}>
                  {new Date(session.scheduledAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </time>
              </div>
              <span className={`status-pill status-${session.status}`}>{session.status}</span>
              {session.status === 'scheduled' && (
                <div className="flex gap-2">
                  {role === 'tutor' && <Button type="button" size="sm" disabled={busy} onClick={() => void updateSession(session.id, 'complete')}>Mark complete</Button>}
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void updateSession(session.id, 'cancel')}>Cancel</Button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        !error && <p className="mt-4 text-sm text-muted-foreground">No regular sessions are scheduled yet.</p>
      )}
    </section>
  )
}
