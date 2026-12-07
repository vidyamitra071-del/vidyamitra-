'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export type LearnerProfile = {
  city: string
  learningGoals: string
  interests: string[]
  preferredMode: 'online' | 'offline' | 'both'
}

export function LearnerProfileEditor({ profile }: { profile: LearnerProfile }) {
  const router = useRouter()
  const [interests, setInterests] = useState(profile.interests.join(', '))
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [hasError, setHasError] = useState(false)

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const body = {
      city: String(formData.get('city') ?? '').trim(),
      learningGoals: String(formData.get('learningGoals') ?? '').trim(),
      interests: interests.split(',').map((item) => item.trim()).filter(Boolean),
      preferredMode: formData.get('preferredMode'),
    }

    setPending(true)
    setNotice('')
    setHasError(false)
    try {
      const response = await fetch('/api/learner/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'We could not save your profile.')
      setNotice('Your learner profile has been saved.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'We could not save your profile.')
      setHasError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="dashboard-panel" aria-labelledby="learner-profile-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Make this space yours</p>
          <h2 id="learner-profile-heading">Your learner profile</h2>
          <p>Share your location, interests, and learning goals to keep your account details up to date.</p>
        </div>
      </div>
      <form onSubmit={saveProfile} className="editor-form">
        <div className="editor-field-grid">
          <label className="form-field" htmlFor="learner-city">
            <span>City</span>
            <Input id="learner-city" name="city" maxLength={80} defaultValue={profile.city} />
          </label>
          <label className="form-field" htmlFor="learner-preferred-mode">
            <span>Preferred learning mode</span>
            <select id="learner-preferred-mode" name="preferredMode" className="select-control" defaultValue={profile.preferredMode}>
              <option value="online">Online</option>
              <option value="offline">In person</option>
              <option value="both">Either online or in person</option>
            </select>
          </label>
          <label className="form-field sm:col-span-2" htmlFor="learner-interests">
            <span>Subjects and interests</span>
            <Input id="learner-interests" value={interests} onChange={(event) => setInterests(event.target.value)} maxLength={1600} placeholder="e.g. Algebra, Python, Hindi" />
          </label>
          <label className="form-field sm:col-span-2" htmlFor="learner-goals">
            <span>Learning goals</span>
            <Textarea id="learner-goals" name="learningGoals" maxLength={2000} rows={4} defaultValue={profile.learningGoals} placeholder="What would you like to learn or achieve?" />
          </label>
        </div>
        {notice && <p role={hasError ? 'alert' : 'status'} className={hasError ? 'form-error' : 'form-feedback'}>{notice}</p>}
        <Button type="submit" disabled={pending} className="rounded-full px-6">{pending ? 'Saving…' : 'Save learner profile'}</Button>
      </form>
    </section>
  )
}
