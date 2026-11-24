import type { Metadata } from 'next'
import { eq } from 'drizzle-orm'
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'
import { ContactForm } from '@/components/contact/contact-form'
import { db } from '@/lib/db'
import { contactSettings } from '@/lib/db/schema'

export const metadata: Metadata = { title: 'Contact VidyaMitra' }
export const dynamic = 'force-dynamic'

export default async function ContactPage() {
  const [settings] = await db.select({ contactEmail: contactSettings.contactEmail, phone: contactSettings.phone, whatsapp: contactSettings.whatsapp, address: contactSettings.address, emailEnabled: contactSettings.emailEnabled, phoneEnabled: contactSettings.phoneEnabled, whatsappEnabled: contactSettings.whatsappEnabled, addressEnabled: contactSettings.addressEnabled })
    .from(contactSettings).where(eq(contactSettings.singleton, true)).limit(1)
  const contacts = [
    settings?.emailEnabled && settings.contactEmail ? { label: 'Email', value: settings.contactEmail, href: `mailto:${settings.contactEmail}`, icon: Mail } : null,
    settings?.phoneEnabled && settings.phone ? { label: 'Phone', value: settings.phone, href: `tel:${settings.phone.replace(/[^+\d]/g, '')}`, icon: Phone } : null,
    settings?.whatsappEnabled && settings.whatsapp ? { label: 'WhatsApp', value: settings.whatsapp, href: `https://wa.me/${settings.whatsapp.replace(/\D/g, '')}`, icon: MessageCircle } : null,
    settings?.addressEnabled && settings.address ? { label: 'Address', value: settings.address, href: undefined, icon: MapPin } : null,
  ].filter(Boolean)

  return <><SiteHeader /><main className="contact-page">
    <section className="contact-intro"><p className="section-kicker">We&apos;re here to help</p><h1 className="section-title">A human is always part of the picture.</h1><p className="section-description">Questions about your profile, a demo session or how we keep learning safe? Send us a note and our team will be in touch.</p></section>
    <section className="contact-content">
      <div className="contact-info-panel"><p className="section-kicker">Reach the team</p><h2>How can we help?</h2><p>We&apos;ll read your message and get back to you as soon as we can.</p>
        {contacts.length ? <ul className="contact-info-list">{contacts.map((contact) => {
          if (!contact) return null
          const Icon = contact.icon
          return <li key={contact.label}><span className="contact-info-icon"><Icon aria-hidden="true" /></span><div><span>{contact.label}</span>{contact.href ? <a href={contact.href}>{contact.value}</a> : <strong>{contact.value}</strong>}</div></li>
        })}</ul> : <div className="contact-private-note"><Mail aria-hidden="true" /><p>Our direct contact details are being set up. Please use the form and our team will reach you.</p></div>}
      </div>
      <div className="contact-form-panel"><ContactForm /></div>
    </section>
  </main><SiteFooter /></>
}
