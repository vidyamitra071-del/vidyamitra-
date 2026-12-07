'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { CalendarDays, Heart, LoaderCircle, Flag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export function TutorActions({ tutorId, isLearner, initialFavorited, demoFee }: { tutorId: string; isLearner: boolean; initialFavorited: boolean; demoFee: string | null }) {
  const [favorited, setFavorited] = useState(initialFavorited)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')

  async function toggleFavorite() {
    setPending(true)
    setMessage('')
    try {
      const response = await fetch('/api/favorites', {
        method: favorited ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tutorId }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error || 'Could not update your saved list.')
      setFavorited(!favorited)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update your saved list.')
    } finally {
      setPending(false)
    }
  }

  async function requestDemo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const selectedTime = String(formData.get('scheduledAt') ?? '')
    const scheduledAt = new Date(selectedTime)
    const proposedDemoFee = String(formData.get('demoFee') ?? '').trim()
    if (Number.isNaN(scheduledAt.getTime())) {
      setMessage('Choose a valid demo time.')
      return
    }
    setPending(true)
    setMessage('')
    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tutorId, scheduledAt: scheduledAt.toISOString(), demoFee: proposedDemoFee }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error || 'We could not send that demo request.')
      setMessage('Your demo request and proposed fee are with the tutor. The tutor must accept both the time and fee before confirming.')
      form.reset()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'We could not send that demo request.')
    } finally {
      setPending(false)
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setPending(true)
    setMessage('')
    try {
      const response = await fetch('/api/reports', { method: 'POST', body: formData })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error || 'We could not submit your report.')
      setMessage('Thank you. Our team will review your report.')
      form.reset()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'We could not submit your report.')
    } finally {
      setPending(false)
    }
  }

  if (!isLearner) {
    return <div className="profile-action-card"><p className="text-sm text-muted-foreground">A learner account is needed to save tutors or request a demo.</p><Link href="/sign-in" className="profile-action-link">Sign in to get started <span aria-hidden="true">→</span></Link></div>
  }

  return (
    <div className="profile-action-card">
      <div className="profile-action-heading"><div><p className="section-kicker">A good first step</p><h2>Try a demo session</h2></div><CalendarDays aria-hidden="true" /></div>
      <p className="profile-action-copy">Choose a time and enter the demo fee you are proposing. The tutor sees the exact amount and must accept it before confirming. Payment is arranged directly between you and the tutor, outside VidyaMitra.</p>
      <form onSubmit={requestDemo} className="demo-request-form">
        <label className="form-field" htmlFor="scheduledAt"><span>Preferred date &amp; time</span><Input id="scheduledAt" name="scheduledAt" type="datetime-local" required /></label>
        <label className="form-field" htmlFor="demoFee"><span>Proposed demo fee (₹)</span><Input id="demoFee" name="demoFee" type="number" min="0" max="99999999.99" step="0.01" defaultValue={demoFee ?? ''} required /></label>
        {demoFee === null ? <p className="fee-help">No fee is listed yet. The tutor will review and accept your proposed amount before confirming.</p> : <p className="fee-help">The tutor&apos;s listed fee of ₹{Number(demoFee).toLocaleString('en-IN')} is prefilled. Adjust it to the amount you&apos;re proposing.</p>}
        <Button type="submit" disabled={pending} className="w-full rounded-full">
          {pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : null}
          Request a demo
        </Button>
      </form>
      <Button type="button" variant="outline" disabled={pending} onClick={toggleFavorite} className="mt-3 w-full rounded-full">
        <Heart data-icon="inline-start" aria-hidden="true" className={favorited ? 'fill-current text-rose-600' : ''} />
        {favorited ? 'Saved to your list' : 'Save this tutor'}
      </Button>
      {message && <p role="status" className="form-feedback">{message}</p>}
      <details className="report-details">
        <summary><Flag aria-hidden="true" /> Report this profile</summary>
        <form onSubmit={submitReport} className="report-form">
          <input type="hidden" name="reportedUserId" value={tutorId} />
          <label className="form-field" htmlFor="report-category"><span>Reason</span><select id="report-category" className="select-control" name="category" required defaultValue=""><option value="" disabled>Select a reason</option><option value="misleading_profile">Misleading profile</option><option value="suspicious_certificate">Certificate concern</option><option value="harassment">Harassment</option><option value="spam">Spam</option><option value="fee_dispute">Fee concern</option><option value="inappropriate_content">Inappropriate content</option><option value="fraud">Fraud</option><option value="other">Other</option></select></label>
          <label className="form-field" htmlFor="report-description"><span>What happened?</span><Textarea id="report-description" name="description" minLength={20} maxLength={3000} required placeholder="Share the details our team should know." /></label>
          <label className="form-field" htmlFor="report-evidence"><span>Evidence (optional)</span><Input id="report-evidence" type="file" name="evidence" accept="application/pdf,image/jpeg,image/png" /></label>
          <Button type="submit" variant="secondary" disabled={pending} className="rounded-full">Submit report</Button>
        </form>
      </details>
    </div>
  )
}
