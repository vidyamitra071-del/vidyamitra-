'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarPlus, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
type Slot = { weekday: number; startTime: string; endTime: string }
type UnavailableDate = { date: string; reason: string }

export function AvailabilityEditor({ initialSlots, initialUnavailableDates }: { initialSlots: Slot[]; initialUnavailableDates: UnavailableDate[] }) {
  const router = useRouter()
  const [slots, setSlots] = useState(initialSlots)
  const [unavailableDates, setUnavailableDates] = useState(initialUnavailableDates)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/tutor/availability', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slots, unavailableDates }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not save availability.')
      setNotice('Your schedule has been saved.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save availability.')
    } finally {
      setPending(false)
    }
  }
  return (
    <form onSubmit={save} className="editor-form">
      <div className="editor-section-heading"><div><h3>Weekly teaching hours</h3><p>Choose the windows when learners can request a demo.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setSlots((current) => [...current, { weekday: 1, startTime: '09:00', endTime: '10:00' }])}><Plus data-icon="inline-start" aria-hidden="true" /> Add a time</Button></div>
      {slots.length ? slots.map((slot, index) => <div key={index} className="schedule-row">
        <label className="sr-only" htmlFor={`weekday-${index}`}>Day for time slot {index + 1}</label>
        <select id={`weekday-${index}`} className="select-control" value={slot.weekday} onChange={(event) => setSlots((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, weekday: Number(event.target.value) } : item))}>{weekdays.map((day, dayIndex) => <option key={day} value={dayIndex}>{day}</option>)}</select>
        <label className="sr-only" htmlFor={`start-${index}`}>Start time for slot {index + 1}</label><Input id={`start-${index}`} type="time" value={slot.startTime} onChange={(event) => setSlots((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, startTime: event.target.value } : item))} />
        <span className="schedule-dash">to</span>
        <label className="sr-only" htmlFor={`end-${index}`}>End time for slot {index + 1}</label><Input id={`end-${index}`} type="time" value={slot.endTime} onChange={(event) => setSlots((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, endTime: event.target.value } : item))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove time slot ${index + 1}`} onClick={() => setSlots((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 aria-hidden="true" /></Button>
      </div>) : <div className="schedule-empty"><CalendarPlus aria-hidden="true" /><p>Add a time window so learners know when to request a demo.</p></div>}
      <div className="editor-section-heading mt-6"><div><h3>Dates off</h3><p>Let learners know when you are unavailable.</p></div><Button type="button" variant="outline" size="sm" onClick={() => setUnavailableDates((current) => [...current, { date: '', reason: '' }])}><Plus data-icon="inline-start" aria-hidden="true" /> Add a date</Button></div>
      {unavailableDates.map((item, index) => <div key={index} className="schedule-row unavailable-row">
        <label className="sr-only" htmlFor={`date-off-${index}`}>Unavailable date {index + 1}</label><Input id={`date-off-${index}`} type="date" value={item.date} onChange={(event) => setUnavailableDates((current) => current.map((date, itemIndex) => itemIndex === index ? { ...date, date: event.target.value } : date))} />
        <label className="sr-only" htmlFor={`date-reason-${index}`}>Reason for unavailability {index + 1}</label><Input id={`date-reason-${index}`} maxLength={160} value={item.reason} placeholder="Optional note" onChange={(event) => setUnavailableDates((current) => current.map((date, itemIndex) => itemIndex === index ? { ...date, reason: event.target.value } : date))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove unavailable date ${index + 1}`} onClick={() => setUnavailableDates((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 aria-hidden="true" /></Button>
      </div>)}
      {notice && <p role="status" className="form-feedback">{notice}</p>}
      <Button type="submit" disabled={pending} className="mt-5 rounded-full px-6">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : null} Save availability</Button>
    </form>
  )
}
