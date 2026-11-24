'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Heart, LoaderCircle } from 'lucide-react'

export function FavoriteButton({ tutorId, initialFavorited }: { tutorId: string; initialFavorited: boolean }) {
  const [favorited, setFavorited] = useState(initialFavorited)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  async function toggleFavorite() {
    setPending(true)
    setError(false)
    try {
      const response = await fetch('/api/favorites', {
        method: favorited ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tutorId }),
      })
      if (!response.ok) {
        if (response.status === 401) setError(true)
        else throw new Error('Could not update favorite')
        return
      }
      setFavorited(!favorited)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="favorite-control">
      <button type="button" onClick={toggleFavorite} disabled={pending} aria-label={favorited ? 'Remove tutor from saved list' : 'Save tutor'} aria-pressed={favorited} className={`favorite-button ${favorited ? 'is-favorited' : ''}`}>
        {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Heart aria-hidden="true" />}
      </button>
      {error && <Link href="/sign-in" className="favorite-hint">Sign in to save</Link>}
    </div>
  )
}
