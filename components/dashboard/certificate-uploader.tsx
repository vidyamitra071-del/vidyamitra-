'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { FileCheck2, FileUp, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Certificate = { id: string; fileName: string; status: string; rejectionReason: string | null; submittedAt: Date }

export function CertificateUploader({ certificates }: { certificates: Certificate[] }) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const file = inputRef.current?.files?.[0]
    if (!file) { setNotice('Choose a certificate file first.'); return }
    const body = new FormData()
    body.append('file', file)
    setPending(true)
    setNotice('')
    try {
      const response = await fetch('/api/tutor/certificates', { method: 'POST', body })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not upload the certificate.')
      setNotice('Your certificate is securely submitted for review.')
      event.currentTarget.reset()
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not upload the certificate.')
    } finally {
      setPending(false)
    }
  }
  return (
    <div>
      <form onSubmit={upload} className="certificate-upload-form">
        <label className="form-field" htmlFor="certificate"><span>Certificate file</span><Input ref={inputRef} id="certificate" type="file" accept="application/pdf,image/jpeg,image/png" required /></label>
        <p className="upload-note">PDF, JPG or PNG · up to 5 MB · Only you and authorized admins can access the file.</p>
        <Button type="submit" disabled={pending} className="rounded-full">{pending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <FileUp data-icon="inline-start" aria-hidden="true" />} Submit for review</Button>
      </form>
      {notice && <p role="status" className="form-feedback">{notice}</p>}
      <div className="certificate-list">
        {certificates.length ? certificates.map((certificate) => (
          <article key={certificate.id} className="certificate-row">
            <span className="certificate-icon"><FileCheck2 aria-hidden="true" /></span>
            <div className="certificate-info"><strong>{certificate.fileName}</strong><span>Submitted {new Date(certificate.submittedAt).toLocaleDateString('en-IN')}</span>{certificate.rejectionReason && <small>{certificate.rejectionReason}</small>}</div>
            <span className={`status-pill status-${certificate.status}`}>{certificate.status.replace('_', ' ')}</span>
            <a className="download-link" href={`/api/tutor/certificates/${encodeURIComponent(certificate.id)}`}>View</a>
          </article>
        )) : <p className="text-sm text-muted-foreground">No certificates uploaded yet.</p>}
      </div>
    </div>
  )
}
