'use client'

import { useState, type FormEvent } from 'react'
import { LoaderCircle, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export function ContactForm() {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setPending(true)
    setNotice('')
    setFailed(false)
    try {
      const response = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(data)) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'We could not send your message.')
      form.reset()
      setNotice('Thanks for reaching out. Your message is with our team.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'We could not send your message.')
      setFailed(true)
    } finally { setPending(false) }
  }
  return <form onSubmit={submit} className="contact-form">
    <label className="form-field" htmlFor="fullName"><span>Your name</span><Input id="fullName" name="fullName" required minLength={2} maxLength={100} autoComplete="name" /></label>
    <label className="form-field" htmlFor="email"><span>Email address</span><Input id="email" name="email" type="email" required maxLength={254} autoComplete="email" /></label>
    <label className="form-field" htmlFor="subject"><span>What can we help with?</span><Input id="subject" name="subject" required minLength={3} maxLength={120} /></label>
    <label className="form-field" htmlFor="message"><span>Your message</span><Textarea id="message" name="message" required minLength={20} maxLength={3000} rows={6} /></label>
    {notice && <p role="status" className={failed ? 'form-error' : 'form-feedback'}>{notice}</p>}
    <Button type="submit" disabled={pending} className="rounded-full px-6">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Send data-icon="inline-start" aria-hidden="true" />} Send message</Button>
  </form>
}
