import { count, desc, eq, inArray } from 'drizzle-orm'
import { CalendarDays, FileCheck2, Flag, Mail, ShieldCheck, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PortalLayout } from '@/components/dashboard/portal-layout'
import { CertificateReview } from '@/components/admin/certificate-review'
import { ReportReview } from '@/components/admin/report-review'
import { ContactSettingsForm } from '@/components/admin/contact-settings-form'
import { TutorVerification } from '@/components/admin/tutor-verification'
import { AccountManagement } from '@/components/admin/account-management'
import { AuditHistory } from '@/components/admin/audit-history'
import { ActivityMonitor } from '@/components/admin/activity-monitor'
import { requireRole } from '@/lib/auth-server'
import { db } from '@/lib/db'
import { contactSettings, contactSubmissions, demoBookings, profiles, regularSessions, tutorCertificates, userReports } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export default async function AdminDashboard() {
  const admin = await requireRole('admin')
  const [users, tutors, learners, pendingCertificates, openReports, bookingTotal, sessionTotal, certificateRows, reportRows, settingsRows, submissions] = await Promise.all([
    db.select({ total: count() }).from(profiles),
    db.select({ total: count() }).from(profiles).where(eq(profiles.role, 'tutor')),
    db.select({ total: count() }).from(profiles).where(eq(profiles.role, 'learner')),
    db.select({ total: count() }).from(tutorCertificates).where(eq(tutorCertificates.status, 'pending')),
    db.select({ total: count() }).from(userReports).where(inArray(userReports.status, ['pending', 'under_review'])),
    db.select({ total: count() }).from(demoBookings),
    db.select({ total: count() }).from(regularSessions),
    db.select({ id: tutorCertificates.id, tutorId: tutorCertificates.tutorId, tutorName: profiles.name, fileName: tutorCertificates.fileName, contentType: tutorCertificates.contentType, submittedAt: tutorCertificates.submittedAt }).from(tutorCertificates)
      .innerJoin(profiles, eq(profiles.id, tutorCertificates.tutorId)).where(eq(tutorCertificates.status, 'pending')).orderBy(desc(tutorCertificates.submittedAt)).limit(50),
    db.select({ id: userReports.id, reporterId: userReports.reporterId, reportedUserId: userReports.reportedUserId, category: userReports.category, description: userReports.description, evidencePath: userReports.evidencePath, createdAt: userReports.createdAt }).from(userReports)
      .where(inArray(userReports.status, ['pending', 'under_review'])).orderBy(desc(userReports.createdAt)).limit(50),
    db.select().from(contactSettings).limit(1),
    db.select({ id: contactSubmissions.id, fullName: contactSubmissions.fullName, email: contactSubmissions.email, subject: contactSubmissions.subject, message: contactSubmissions.message, createdAt: contactSubmissions.createdAt }).from(contactSubmissions).orderBy(desc(contactSubmissions.createdAt)).limit(20),
  ])
  const reportUserIds = [...new Set(reportRows.flatMap((report) => [report.reporterId, report.reportedUserId]))]
  const reportUsers = reportUserIds.length ? await db.select({ id: profiles.id, name: profiles.name }).from(profiles).where(inArray(profiles.id, reportUserIds)) : []
  const names = new Map(reportUsers.map((person) => [person.id, person.name]))
  const settings = settingsRows[0] ?? { contactEmail: null, phone: null, whatsapp: null, address: null, emailEnabled: false, phoneEnabled: false, whatsappEnabled: false, addressEnabled: false }

  return <PortalLayout role="admin" name={admin.name.split(' ')[0]}>
    <div className="portal-page-heading"><div><p className="section-kicker">Care for the community</p><h1>Trust is built in the details.</h1><p>Review credentials, respond to reports and keep public contact details accurate.</p></div><Badge variant="outline">Admin console</Badge></div>
    <section className="dashboard-stats" aria-label="Platform overview">
      <article className="dashboard-stat"><span className="stat-icon stat-lavender"><UsersRound aria-hidden="true" /></span><div><span>Accounts</span><strong>{users[0]?.total ?? 0}</strong><small>{tutors[0]?.total ?? 0} tutors · {learners[0]?.total ?? 0} learners</small></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-peach"><FileCheck2 aria-hidden="true" /></span><div><span>Pending credentials</span><strong>{pendingCertificates[0]?.total ?? 0}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-green"><Flag aria-hidden="true" /></span><div><span>Open reports</span><strong>{openReports[0]?.total ?? 0}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-lavender"><CalendarDays aria-hidden="true" /></span><div><span>Demo bookings</span><strong>{bookingTotal[0]?.total ?? 0}</strong></div></article>
      <article className="dashboard-stat"><span className="stat-icon stat-peach"><CalendarDays aria-hidden="true" /></span><div><span>Regular sessions</span><strong>{sessionTotal[0]?.total ?? 0}</strong></div></article>
    </section>
    <TutorVerification />
    <AccountManagement />
    <ActivityMonitor />
    <section id="certificates" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Private documents</p><h2>Credential review</h2><p>Only verified admin accounts can download and review these files.</p></div><ShieldCheck aria-hidden="true" /></div><CertificateReview certificates={certificateRows} /></section>
    <section id="reports" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Community care</p><h2>Abuse &amp; safety reports</h2></div><Badge variant="outline">{openReports[0]?.total ?? 0} open</Badge></div><ReportReview reports={reportRows.map((report) => ({ ...report, reporterName: names.get(report.reporterId) ?? 'Unavailable account', reportedName: names.get(report.reportedUserId) ?? 'Unavailable account' }))} /></section>
    <section id="contact-settings" className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Make the right path visible</p><h2>Public contact settings</h2><p>Contact details stay private unless you explicitly enable each field.</p></div><Mail aria-hidden="true" /></div><ContactSettingsForm settings={settings} /></section>
    <section className="dashboard-panel"><div className="dashboard-panel-heading"><div><p className="section-kicker">Inbox</p><h2>Contact submissions</h2></div><Badge variant="outline">{submissions.length} recent</Badge></div>
      {submissions.length ? <div className="contact-submission-list">{submissions.map((item) => <article key={item.id} className="contact-submission"><div><strong>{item.subject}</strong><span>{item.fullName} · <a href={`mailto:${encodeURIComponent(item.email)}`}>{item.email}</a> · {new Date(item.createdAt).toLocaleDateString('en-IN')}</span></div><p>{item.message}</p></article>)}</div> : <div className="admin-empty"><p>No contact messages yet.</p></div>}
    </section>
    <AuditHistory />
  </PortalLayout>
}
