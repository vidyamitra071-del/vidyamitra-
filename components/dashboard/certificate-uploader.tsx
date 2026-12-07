
'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { FileCheck2, FileUp, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Certificate = {
  id: string
  fileName: string
  status: string
  rejectionReason: string | null
  submittedAt: Date
}

const maxFileSize = 4 * 1024 * 1024

const allowedTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
])

export function CertificateUploader({
  tutorId,
  certificates,
}: {
  tutorId: string
  certificates: Certificate[]
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeError, setNoticeError] = useState(false)

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget

    const file = inputRef.current?.files?.[0]

    if (!file) {
      setNotice('Choose a certificate file first.')
      setNoticeError(true)
      return
    }

    if (!allowedTypes.has(file.type)) {
      setNotice('Only PDF, JPG and PNG files are allowed.')
      setNoticeError(true)
      return
    }

    if (file.size < 1 || file.size > maxFileSize) {
      setNotice('The certificate file must be no larger than 4 MB.')
      setNoticeError(true)
      return
    }

    const body = new FormData()
    body.append('file', file)

    setPending(true)
    setNotice('')
    setNoticeError(false)

    try {
      const response = await fetch('/api/tutor/certificates', {
        method: 'POST',
        body,
      })

      const result = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          result?.error || 'Could not upload the certificate.',
        )
      }

      setNotice('Your certificate is securely submitted for review.')
      form.reset()
      router.refresh()
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Could not upload the certificate.',
      )
      setNoticeError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div>
      <form onSubmit={upload} className="certificate-upload-form">
        <label className="form-field" htmlFor="certificate">
          <span>Certificate file</span>
          <Input
            ref={inputRef}
            id="certificate"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            required
          />
        </label>

        <p className="upload-note">
          PDF, JPG or PNG · up to 4 MB · Only you and authorized admins can
          access the file.
        </p>

        <Button
          type="submit"
          disabled={pending}
          className="rounded-full"
        >
          {pending ? (
            <LoaderCircle
              className="animate-spin"
              data-icon="inline-start"
              aria-hidden="true"
            />
          ) : (
            <FileUp
              data-icon="inline-start"
              aria-hidden="true"
            />
          )}
          Submit for review
        </Button>
      </form>

      {notice && (
        <p role={noticeError ? 'alert' : 'status'} className={noticeError ? 'form-error' : 'form-feedback'}>
          {notice}
        </p>
      )}

      <div className="certificate-list">
        {certificates.length ? (
          certificates.map((certificate) => (
            <article
              key={certificate.id}
              className="certificate-row"
            >
              <span className="certificate-icon">
                <FileCheck2 aria-hidden="true" />
              </span>

              <div className="certificate-info">
                <strong>{certificate.fileName}</strong>
                <span>
                  Submitted{' '}
                  {new Date(certificate.submittedAt).toLocaleDateString(
                    'en-IN',
                  )}
                </span>
                {certificate.rejectionReason && (
                  <small>{certificate.rejectionReason}</small>
                )}
              </div>

              <span
                className={`status-pill status-${certificate.status}`}
              >
                {certificate.status.replace('_', ' ')}
              </span>

              <a
                className="download-link"
                href={`/api/tutor/certificates/${encodeURIComponent(certificate.id)}?tutorId=${encodeURIComponent(tutorId)}`}
              >
                View
              </a>
            </article>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No certificates uploaded yet.
          </p>
        )}
      </div>
    </div>
  )
}
