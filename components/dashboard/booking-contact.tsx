'use client'

import { useState } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'

type ContactDetails = { phone: string | null; whatsapp: string | null }

export function BookingContact({ bookingId }: { bookingId: string }) {
  const [contact, setContact] = useState<ContactDetails | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function loadContact() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/contact`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load tutor contact details.')
      setContact(result)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load tutor contact details.')
    } finally {
      setLoading(false)
    }
  }

  if (!contact) {
    return (
      <div>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void loadContact()}>
          {loading ? 'Loading contact…' : 'Contact tutor'}
        </Button>
        {error && <p role="alert" className="form-error mt-2">{error}</p>}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      {contact.phone && <a className="message-link" href={`tel:${contact.phone}`}><Phone size={16} aria-hidden="true" /> Call tutor</a>}
      {contact.whatsapp && <a className="message-link" href={contact.whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>}
    </div>
  )
}
