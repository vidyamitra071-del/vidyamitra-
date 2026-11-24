'use client'

import { useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'

const categories = [
  ['academic', 'School & college'],
  ['programming', 'Tech & coding'],
  ['languages', 'Languages'],
  ['communication', 'Communication'],
  ['music', 'Music'],
  ['sports', 'Sports & fitness'],
  ['arts', 'Arts & crafts'],
  ['other', 'Other skills'],
]

export function TutorSearchForm({
  q = '',
  city = '',
  category = '',
  maxFee = '',
  weekday = '',
}: {
  q?: string
  city?: string
  category?: string
  maxFee?: string
  weekday?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = new URLSearchParams()
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) query.set(key, value.trim())
    }

    const destination = query.size ? `/tutors?${query.toString()}` : '/tutors'
    startTransition(() => router.push(destination))
  }

  return (
    <form onSubmit={handleSubmit} className="directory-filters">
      <label className="form-field" htmlFor="directory-q">
        <span>Subject or skill</span>
        <Input id="directory-q" name="q" defaultValue={q} placeholder="Try biology, guitar, Python…" />
      </label>
      <label className="form-field" htmlFor="directory-city">
        <span>City</span>
        <Input id="directory-city" name="city" defaultValue={city} placeholder="Anywhere or online" />
      </label>
      <label className="form-field" htmlFor="directory-category">
        <span>Category</span>
        <select id="directory-category" name="category" defaultValue={category} className="select-control">
          <option value="">All categories</option>
          {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="form-field" htmlFor="directory-fee">
        <span>Max hourly rate</span>
        <Input id="directory-fee" type="number" name="maxFee" min="0" max="100000" step="100" defaultValue={maxFee} placeholder="₹ Any" />
      </label>
      <label className="form-field" htmlFor="directory-weekday">
        <span>Available on</span>
        <select id="directory-weekday" name="weekday" defaultValue={weekday} className="select-control">
          <option value="">Any day</option>
          {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => <option key={day} value={index}>{day}</option>)}
        </select>
      </label>
      <button type="submit" className="filter-submit" disabled={pending} aria-busy={pending}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
        {pending ? 'Searching…' : 'Search tutors'}
      </button>
    </form>
  )
}
