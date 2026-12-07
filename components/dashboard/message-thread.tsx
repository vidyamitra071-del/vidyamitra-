'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, LoaderCircle, Send } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type Message = { id: string; senderId: string; body: string; createdAt: Date | string }

export function MessageThread({ bookingId, currentUserId, otherName, initialMessages, dashboardHref }: { bookingId: string; currentUserId: string; otherName: string; initialMessages: Message[]; dashboardHref: string }) {
  const [messages, setMessages] = useState(initialMessages)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    void fetch('/api/messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId }),
      signal: controller.signal,
    }).then(async (response) => {
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not mark messages as read.')
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setNotice(error instanceof Error ? error.message : 'Could not mark messages as read.')
      }
    })

    return () => controller.abort()
  }, [bookingId])

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const body = String(data.get('body') ?? '').trim()
    if (!body) return
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, body }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not send your message.')
      setMessages((current) => [...current, result])
      form.reset()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not send your message.')
    } finally {
      setPending(false)
    }
  }
  return (
    <section className="message-thread">
      <div className="message-thread-heading"><Link href={dashboardHref} className="back-link"><ArrowLeft aria-hidden="true" /> Back to demos</Link><div><p className="section-kicker">A thoughtful conversation</p><h1>Messages with {otherName}</h1></div></div>
      <div className="message-list" aria-live="polite">
        {messages.length ? messages.map((message) => <article key={message.id} className={`message-bubble ${message.senderId === currentUserId ? 'message-mine' : ''}`}><p>{message.body}</p><time dateTime={new Date(message.createdAt).toISOString()}>{new Date(message.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time></article>) : <p className="message-empty">Say hello and talk through your next step.</p>}
      </div>
      <form onSubmit={send} className="message-composer"><label className="sr-only" htmlFor="message-body">Write a message</label><Textarea id="message-body" name="body" maxLength={4000} rows={3} required placeholder="Write a thoughtful note…" /><Button type="submit" disabled={pending} className="rounded-full">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Send data-icon="inline-start" aria-hidden="true" />} Send</Button></form>
      {notice && <p role="alert" className="form-error">{notice}</p>}
    </section>
  )
}
