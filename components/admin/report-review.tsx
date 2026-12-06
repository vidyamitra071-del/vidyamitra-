'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type Report = { id: string; reporterName: string; reportedName: string; category: string; description: string; evidencePath: string | null; createdAt: Date }

export function ReportReview({ reports }: { reports: Report[] }) {
  const router = useRouter()
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState('')
  async function update(id: string, status: 'under_review' | 'resolved' | 'rejected', form: HTMLFormElement) {
    const adminNotes = String(new FormData(form).get('adminNotes') ?? '')
    if (status !== 'under_review' && adminNotes.trim().length < 5) {
      setNotice('Add a reason of at least five characters before resolving or dismissing a report.')
      return
    }
    setBusyId(id)
    setNotice('')
    try {
      const response = await fetch(`/api/admin/reports/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, adminNotes }) })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not update this report.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update this report.')
    } finally { setBusyId('') }
  }
  if (!reports.length) return <div className="admin-empty"><p>No reports are waiting for review.</p></div>
  return <div className="admin-review-list">
    {reports.map((report) => <article className="report-card" key={report.id}>
      <div className="report-card-head"><div><span className="status-pill status-pending">{report.category.replaceAll('_', ' ')}</span><p className="report-meta">Reported by {report.reporterName} · {new Date(report.createdAt).toLocaleDateString('en-IN')}</p></div><strong>About {report.reportedName}</strong></div>
      <p className="report-description">{report.description}</p>
      {report.evidencePath && <a className="download-link" href={`/api/admin/reports/${encodeURIComponent(report.id)}/evidence`}><ExternalLink aria-hidden="true" /> Download private evidence</a>}
      <form className="report-review-form"><label className="form-field" htmlFor={`notes-${report.id}`}><span>Admin notes (required to resolve or dismiss)</span><Textarea id={`notes-${report.id}`} name="adminNotes" maxLength={2000} rows={2} placeholder="Add a private reason for the audit log." /></label><div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busyId === report.id} onClick={(event) => update(report.id, 'under_review', event.currentTarget.form!)}>Mark under review</Button><Button type="button" size="sm" disabled={busyId === report.id} onClick={(event) => update(report.id, 'resolved', event.currentTarget.form!)}>Resolve</Button><Button type="button" size="sm" variant="outline" disabled={busyId === report.id} onClick={(event) => update(report.id, 'rejected', event.currentTarget.form!)}>Dismiss</Button>{busyId === report.id && <LoaderCircle className="animate-spin" aria-label="Saving report update" />}</div></form>
    </article>)}
    {notice && <p role="alert" className="form-error">{notice}</p>}
  </div>
}
