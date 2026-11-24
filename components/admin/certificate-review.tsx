'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, FileCheck2, LoaderCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Certificate = { id: string; tutorName: string; tutorId: string; fileName: string; contentType: string; submittedAt: Date }

export function CertificateReview({ certificates }: { certificates: Certificate[] }) {
  const router = useRouter()
  const [busyId, setBusyId] = useState('')
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  async function review(id: string, decision: 'approved' | 'rejected') {
    setBusyId(id)
    setNotice('')
    try {
      const response = await fetch(`/api/admin/certificates/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason: reasons[id] ?? '' }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not review this certificate.')
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not review this certificate.')
    } finally { setBusyId('') }
  }
  if (!certificates.length) return <div className="admin-empty"><BadgeCheck aria-hidden="true" /><p>No credentials are waiting for review.</p></div>
  return <div className="admin-review-list">
    {certificates.map((certificate) => <article className="admin-review-row" key={certificate.id}>
      <span className="certificate-icon"><FileCheck2 aria-hidden="true" /></span>
      <div className="admin-review-info"><strong>{certificate.tutorName}</strong><span>{certificate.fileName} · Submitted {new Date(certificate.submittedAt).toLocaleDateString('en-IN')}</span><a href={`/api/tutor/certificates/${encodeURIComponent(certificate.id)}`} className="download-link">Download private file</a></div>
      <div className="admin-review-actions"><label className="sr-only" htmlFor={`reason-${certificate.id}`}>Reason for rejection of {certificate.fileName}</label><Input id={`reason-${certificate.id}`} value={reasons[certificate.id] ?? ''} maxLength={500} onChange={(event) => setReasons((current) => ({ ...current, [certificate.id]: event.target.value }))} placeholder="Reason if rejecting" /><div className="flex gap-2"><Button size="sm" disabled={busyId === certificate.id} onClick={() => review(certificate.id, 'approved')}><BadgeCheck data-icon="inline-start" aria-hidden="true" /> Approve</Button><Button size="sm" variant="outline" disabled={busyId === certificate.id || !reasons[certificate.id]?.trim()} onClick={() => review(certificate.id, 'rejected')}><X data-icon="inline-start" aria-hidden="true" /> Reject</Button>{busyId === certificate.id && <LoaderCircle className="animate-spin" aria-label="Saving review" />}</div></div>
    </article>)}
    {notice && <p role="alert" className="form-error">{notice}</p>}
  </div>
}
