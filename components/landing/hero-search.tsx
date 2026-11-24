'use client'

import { useTransition, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'

export function HeroSearch() {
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
    <form onSubmit={handleSubmit} className="hero-search" aria-label="Find a tutor">
      <label className="search-field">
        <span>What would you like to learn?</span>
        <Input name="q" placeholder="Try Algebra, Guitar, Python…" aria-label="Subject or skill" />
      </label>
      <label className="search-field search-location">
        <span>Where?</span>
        <Input name="city" placeholder="City or online" aria-label="City" />
      </label>
      <button
        type="submit"
        className="search-submit"
        aria-label={pending ? 'Searching tutors' : 'Search tutors'}
        aria-busy={pending}
        disabled={pending}
      >
        {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
      </button>
    </form>
  )
}
