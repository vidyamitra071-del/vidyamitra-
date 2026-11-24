'use client'

import { useState, type FormEvent } from 'react'
import { LoaderCircle, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Contact = { contactEmail: string | null; phone: string | null; whatsapp: string | null; address: string | null; emailEnabled: boolean; phoneEnabled: boolean; whatsappEnabled: boolean; addressEnabled: boolean }

export function ContactSettingsForm({ settings }: { settings: Contact }) {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/admin/contact-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        contactEmail: data.get('contactEmail'), phone: data.get('phone'), whatsapp: data.get('whatsapp'), address: data.get('address'),
        emailEnabled: data.get('emailEnabled') === 'on', phoneEnabled: data.get('phoneEnabled') === 'on', whatsappEnabled: data.get('whatsappEnabled') === 'on', addressEnabled: data.get('addressEnabled') === 'on',
      }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update contact details.')
      setNotice('Contact details have been saved.')
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not update contact details.') }
    finally { setPending(false) }
  }
  return <form onSubmit={save} className="editor-form">
    <div className="editor-field-grid">
      <label className="form-field" htmlFor="contactEmail"><span>Support email</span><Input id="contactEmail" name="contactEmail" type="email" maxLength={254} defaultValue={settings.contactEmail ?? ''} /></label>
      <label className="form-field" htmlFor="phone"><span>Phone</span><Input id="phone" name="phone" maxLength={40} defaultValue={settings.phone ?? ''} /></label>
      <label className="form-field" htmlFor="whatsapp"><span>WhatsApp</span><Input id="whatsapp" name="whatsapp" maxLength={40} defaultValue={settings.whatsapp ?? ''} /></label>
      <label className="form-field" htmlFor="address"><span>Address</span><Textarea id="address" name="address" maxLength={300} rows={2} defaultValue={settings.address ?? ''} /></label>
    </div>
    <div className="contact-toggle-grid">
      <label><input type="checkbox" name="emailEnabled" defaultChecked={settings.emailEnabled} /> Show support email publicly</label>
      <label><input type="checkbox" name="phoneEnabled" defaultChecked={settings.phoneEnabled} /> Show phone publicly</label>
      <label><input type="checkbox" name="whatsappEnabled" defaultChecked={settings.whatsappEnabled} /> Show WhatsApp publicly</label>
      <label><input type="checkbox" name="addressEnabled" defaultChecked={settings.addressEnabled} /> Show address publicly</label>
    </div>
    {notice && <p role="status" className="form-feedback">{notice}</p>}
    <Button type="submit" disabled={pending} className="rounded-full">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Save data-icon="inline-start" aria-hidden="true" />} Save contact details</Button>
  </form>
}
