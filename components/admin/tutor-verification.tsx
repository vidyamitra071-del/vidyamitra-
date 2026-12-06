'use client'

import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, ExternalLink, LoaderCircle, RefreshCw, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

type VerificationStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'resubmission_required'
type Application = {
  tutorId: string
  name: string
  email: string
  registeredAt: string
  verificationStatus: VerificationStatus
  skills: { name: string; category: string }[]
  certificateStatus: string
}
type Counts = {
  total: number
  draft: number
  pending: number
  approved: number
  rejected: number
  resubmission_required: number
}
type Certificate = {
  id: string
  fileName: string
  contentType: string
  sizeBytes: number
  status: string
  rejectionReason: string | null
  submittedAt: string
}
type Details = {
  tutorId: string
  name: string
  email: string
  registeredAt: string
  accountStatus: string
  headline: string | null
  bio: string | null
  city: string | null
  qualifications: string | null
  yearsExperience: number
  hourlyFee: string | null
  demoFee: string | null
  profilePublished: boolean
  verificationStatus: VerificationStatus
  verificationReason: string | null
  verificationReviewedAt: string | null
  verificationReviewedBy: string | null
  profilePhoto: string | null
  skills: { name: string; category: string }[]
  availability: { weekday: number; startTime: string; endTime: string }[]
  certificates: Certificate[]
  decisionHistory: {
    id: string
    reviewerId: string
    decision: VerificationStatus
    reason: string | null
    reviewedAt: string
  }[]
}

const filters: { value: 'all' | VerificationStatus; label: string }[] = [
  { value: 'all', label: 'All applications' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'resubmission_required', label: 'Resubmission required' },
]
const statusLabels: Record<VerificationStatus, string> = {
  draft: 'Draft',
  pending: 'Pending verification',
  approved: 'Approved',
  rejected: 'Rejected',
  resubmission_required: 'Resubmission required',
}
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function formatCurrency(value: string | null) {
  return value === null ? 'Not provided' : `₹${Number(value).toLocaleString('en-IN')}`
}

function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export function TutorVerification() {
  const [filter, setFilter] = useState<(typeof filters)[number]['value']>('pending')
  const [page, setPage] = useState(1)
  const [applications, setApplications] = useState<Application[]>([])
  const [counts, setCounts] = useState<Counts | null>(null)
  const [total, setTotal] = useState(0)
  const [pageSize, setPageSize] = useState(50)
  const [selected, setSelected] = useState<Details | null>(null)
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const loadApplications = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/admin/tutor-applications?status=${filter}&page=${page}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load tutor applications.')
      setApplications(result.applications)
      setCounts(result.counts)
      setTotal(result.total)
      setPageSize(result.pageSize)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load tutor applications.')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  useEffect(() => {
    void loadApplications()
  }, [loadApplications])

  const loadDetails = useCallback(async (tutorId: string) => {
    setError('')
    setNotice('')
    setReason('')
    setSelected(null)
    try {
      const response = await fetch(`/api/admin/tutor-applications/${encodeURIComponent(tutorId)}`, { cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not load this tutor application.')
      setSelected(result)
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : 'Could not load this tutor application.')
    }
  }, [])

  async function decide(decision: VerificationStatus) {
    if (!selected) return
    if (decision !== 'approved' && reason.trim().length < 5) {
      setError('Enter a reason of at least five characters.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/admin/tutor-applications/${encodeURIComponent(selected.tutorId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(decision === 'approved' ? { decision } : { decision, reason }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not save this decision.')
      await Promise.all([loadApplications(), loadDetails(selected.tutorId)])
      setNotice(`Application ${statusLabels[decision].toLowerCase()}.`)
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : 'Could not save this decision.')
    } finally {
      setSaving(false)
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  return (
    <section id="tutor-verification" className="dashboard-panel" aria-labelledby="tutor-verification-heading">
      <div className="dashboard-panel-heading">
        <div>
          <p className="section-kicker">Review tutor applications</p>
          <h2 id="tutor-verification-heading">Tutor verification</h2>
          <p>Verify qualifications before tutors can publish profiles in learner search.</p>
        </div>
        <ShieldAlert aria-hidden="true" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Tutor application totals">
        {([
          ['Total applications', counts?.total],
          ['Draft', counts?.draft],
          ['Pending', counts?.pending],
          ['Approved', counts?.approved],
          ['Rejected', counts?.rejected],
          ['Resubmission required', counts?.resubmission_required],
        ] as const).map(([label, value]) => (
          <article key={label} className="dashboard-stat">
            <div><span>{label}</span><strong>{value ?? '—'}</strong></div>
          </article>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <label className="form-field min-w-56">
          <span>Filter applications</span>
          <select
            className="select-control"
            value={filter}
            onChange={(event) => {
              setPage(1)
              setFilter(event.target.value as (typeof filters)[number]['value'])
            }}
          >
            {filters.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadApplications()} disabled={loading}>
          {loading ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <RefreshCw data-icon="inline-start" aria-hidden="true" />}
          Refresh
        </Button>
      </div>

      {error && <p role="alert" className="form-error mt-4">{error}</p>}
      {notice && <p role="status" className="form-feedback mt-4">{notice}</p>}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-medium">Tutor</th>
              <th className="px-3 py-3 font-medium">Skill / category</th>
              <th className="px-3 py-3 font-medium">Registered</th>
              <th className="px-3 py-3 font-medium">Certificate</th>
              <th className="px-3 py-3 font-medium">Verification</th>
              <th className="px-3 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody>
            {applications.map((application) => (
              <tr key={application.tutorId} className="border-b last:border-0">
                <td className="px-3 py-3">
                  <strong className="block">{application.name}</strong>
                  <span className="text-muted-foreground">{application.email}</span>
                </td>
                <td className="px-3 py-3">
                  {application.skills.length
                    ? application.skills.map((skill) => `${skill.name} · ${skill.category}`).join(', ')
                    : 'Not provided'}
                </td>
                <td className="px-3 py-3">{new Date(application.registeredAt).toLocaleDateString('en-IN')}</td>
                <td className="px-3 py-3"><Badge variant="outline">{application.certificateStatus.replace('_', ' ')}</Badge></td>
                <td className="px-3 py-3"><Badge variant={application.verificationStatus === 'approved' ? 'default' : 'outline'}>{statusLabels[application.verificationStatus]}</Badge></td>
                <td className="px-3 py-3">
                  <Button type="button" size="sm" variant="outline" onClick={() => void loadDetails(application.tutorId)}>
                    View details
                  </Button>
                </td>
              </tr>
            ))}
            {!loading && applications.length === 0 && (
              <tr><td className="px-3 py-8 text-center text-muted-foreground" colSpan={6}>No applications match this filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Page {page} of {pageCount}</span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            <Button type="button" size="sm" variant="outline" disabled={page >= pageCount || loading} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        </div>
      )}

      {selected && (
        <article className="mt-8 rounded-2xl border p-5" aria-labelledby="selected-tutor-heading">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex size-16 items-center justify-center overflow-hidden rounded-full bg-muted text-xl font-semibold" aria-label={selected.profilePhoto ? 'Tutor profile photo' : 'Profile photo unavailable'}>
                {selected.profilePhoto
                  ? <img src={selected.profilePhoto} alt="" className="size-full object-cover" />
                  : initials(selected.name)}
              </div>
              <div>
                <p className="section-kicker">Tutor application</p>
                <h3 id="selected-tutor-heading" className="text-xl font-semibold">{selected.name}</h3>
                <p className="text-sm text-muted-foreground">{selected.email}</p>
                {!selected.profilePhoto && <p className="text-xs text-muted-foreground">No profile photo on file</p>}
              </div>
            </div>
            <Badge variant={selected.verificationStatus === 'approved' ? 'default' : 'outline'}>
              {statusLabels[selected.verificationStatus]}
            </Badge>
          </div>

          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-xs text-muted-foreground">Registered</dt><dd>{new Date(selected.registeredAt).toLocaleDateString('en-IN')}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Account status</dt><dd>{selected.accountStatus}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Publication</dt><dd>{selected.profilePublished ? 'Published' : 'Not published'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Location</dt><dd>{selected.city || 'Not provided'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Experience</dt><dd>{selected.yearsExperience} years</dd></div>
            <div><dt className="text-xs text-muted-foreground">Hourly fee</dt><dd>{formatCurrency(selected.hourlyFee)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Demo fee</dt><dd>{formatCurrency(selected.demoFee)}</dd></div>
          </dl>

          <section className="mt-6">
            <h4 className="font-semibold">Profile headline and bio</h4>
            <p className="mt-2">{selected.headline || 'No headline provided'}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{selected.bio || 'No bio provided'}</p>
          </section>

          <section className="mt-6">
            <h4 className="font-semibold">Qualifications</h4>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{selected.qualifications || 'No qualifications provided.'}</p>
          </section>

          <section className="mt-6">
            <h4 className="font-semibold">Skills and categories</h4>
            {selected.skills.length ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {selected.skills.map((skill) => <li key={`${skill.category}-${skill.name}`}><Badge variant="outline">{skill.name} · {skill.category}</Badge></li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">No skills provided.</p>}
          </section>

          <section className="mt-6">
            <h4 className="font-semibold">Availability</h4>
            {selected.availability.length ? (
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {selected.availability.map((slot) => (
                  <li key={`${slot.weekday}-${slot.startTime}-${slot.endTime}`} className="text-sm">
                    {weekdays[slot.weekday]} · {slot.startTime.slice(0, 5)}–{slot.endTime.slice(0, 5)}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">No availability provided.</p>}
          </section>

          <section className="mt-6">
            <h4 className="font-semibold">Qualifications and uploaded certificates</h4>
            {selected.certificates.length ? (
              <ul className="mt-2 divide-y rounded-xl border">
                {selected.certificates.map((certificate) => (
                  <li key={certificate.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div>
                      <strong className="block">{certificate.fileName}</strong>
                      <span className="text-xs text-muted-foreground">
                        {certificate.contentType} · {(certificate.sizeBytes / 1024).toFixed(0)} KB · {new Date(certificate.submittedAt).toLocaleDateString('en-IN')}
                      </span>
                      {certificate.rejectionReason && <p className="text-sm">{certificate.rejectionReason}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{certificate.status}</Badge>
                      <a
                        className="download-link inline-flex items-center gap-1"
                        href={`/api/tutor/certificates/${encodeURIComponent(certificate.id)}?tutorId=${encodeURIComponent(selected.tutorId)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View original <ExternalLink size={14} aria-hidden="true" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">No certificates uploaded.</p>}
          </section>

          {selected.verificationReason && (
            <p className="mt-5 rounded-lg bg-muted p-3 text-sm">
              Previous decision reason: {selected.verificationReason}
              {selected.verificationReviewedAt && ` · ${new Date(selected.verificationReviewedAt).toLocaleString('en-IN')}`}
            </p>
          )}

          <section className="mt-6">
            <h4 className="font-semibold">Decision history</h4>
            {selected.decisionHistory.length ? (
              <ol className="mt-2 divide-y rounded-xl border">
                {selected.decisionHistory.map((decision) => (
                  <li key={decision.id} className="space-y-1 p-3 text-sm">
                    <p className="font-medium">
                      {statusLabels[decision.decision]} · {new Date(decision.reviewedAt).toLocaleString('en-IN')}
                    </p>
                    <p className="text-muted-foreground">Reviewer ID: {decision.reviewerId}</p>
                    {decision.reason && <p className="whitespace-pre-wrap">{decision.reason}</p>}
                  </li>
                ))}
              </ol>
            ) : <p className="mt-2 text-sm text-muted-foreground">No Admin decisions recorded yet.</p>}
          </section>

          <section className="mt-6 border-t pt-5">
            <h4 className="font-semibold">Record a decision</h4>
            <label className="form-field mt-3">
              <span>Reason for rejection or requested corrections</span>
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                minLength={5}
                rows={3}
                placeholder="Required for rejection or corrections"
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" disabled={saving} onClick={() => void decide('approved')}>
                {saving ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <BadgeCheck data-icon="inline-start" aria-hidden="true" />}
                Approve
              </Button>
              <Button type="button" variant="outline" disabled={saving || reason.trim().length < 5} onClick={() => void decide('rejected')}>
                Reject
              </Button>
              <Button type="button" variant="outline" disabled={saving || reason.trim().length < 5} onClick={() => void decide('resubmission_required')}>
                Request resubmission
              </Button>
            </div>
          </section>
        </article>
      )}
    </section>
  )
}
