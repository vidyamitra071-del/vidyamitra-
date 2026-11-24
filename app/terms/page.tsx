import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { SiteFooter } from '@/components/layout/site-footer'

export const metadata: Metadata = { title: 'Community standards & privacy' }

export default function TermsPage() {
  return <><SiteHeader /><main className="policy-page">
    <header className="policy-header"><p className="section-kicker">Our promise to one another</p><h1 className="section-title">Community standards &amp; privacy.</h1><p className="section-description">VidyaMitra is built on trust. These practical guidelines help every learner and tutor feel safe taking the next step.</p></header>
    <div className="policy-content">
      <section><span>01</span><div><h2>Learning, with respect</h2><p>Use VidyaMitra to build genuine learning relationships. Be respectful in profiles, messages and sessions. Harassment, discrimination, impersonation, fraud and misleading claims are not welcome.</p></div></section>
      <section><span>02</span><div><h2>Credentials stay private</h2><p>Academic certificates are uploaded to private storage and are available only to the tutor who submitted them and authorized administrators reviewing them. A verified status may appear on a public profile; the document itself does not.</p></div></section>
      <section><span>03</span><div><h2>Clear demos, clear expectations</h2><p>Tutors may list a starting demo fee, and learners can propose an amount when requesting a demo. The tutor accepts the time and fee before confirmation. Payments are arranged directly between the learner and tutor, outside VidyaMitra. Learners choose whether to continue after a demo.</p></div></section>
      <section><span>04</span><div><h2>Contact is shared intentionally</h2><p>Support contact details are displayed only when an administrator enables them. Learner and tutor profile information is used to provide discovery, booking, messaging and moderation features.</p></div></section>
      <section><span>05</span><div><h2>Report a concern</h2><p>If something feels unsafe or misleading, use the report control on a tutor profile. Authorized admins review reports and may take action to protect the community. Do not upload sensitive documents as report evidence unless they are needed for that report.</p></div></section>
      <section><span>06</span><div><h2>Your account and data</h2><p>Keep your password private. Do not share other people&apos;s personal information without their permission. If you need help with your account or want to ask about your data, <a href="/contact">contact our team</a>.</p></div></section>
    </div>
    <p className="policy-note">These are platform guidelines and a plain-language privacy summary, not legal advice. Before opening the service to the public, have the final terms and privacy notice reviewed for your organization and jurisdiction.</p>
  </main><SiteFooter /></>
}
