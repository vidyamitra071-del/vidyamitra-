'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ImageUp, LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const maxFileSize = 4 * 1024 * 1024
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

export function TutorPhotoUploader({
  tutorId,
  name,
  hasPhoto,
}: {
  tutorId: string
  name: string
  hasPhoto: boolean
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState(false)

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const file = inputRef.current?.files?.[0]
    if (!file) {
      setNotice('Choose a photo first.')
      setError(true)
      return
    }
    if (!allowedTypes.has(file.type)) {
      setNotice('Only JPEG, PNG and WebP images are allowed.')
      setError(true)
      return
    }
    if (file.size < 1 || file.size > maxFileSize) {
      setNotice('The photo must be no larger than 4 MB.')
      setError(true)
      return
    }

    const body = new FormData()
    body.append('file', file)
    setPending(true)
    setNotice('')
    setError(false)

    try {
      const response = await fetch('/api/tutor/profile/photo', { method: 'POST', body })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Could not save your photo.')
      setNotice('Your profile photo was saved privately.')
      form.reset()
      router.refresh()
    } catch (uploadError) {
      setNotice(uploadError instanceof Error ? uploadError.message : 'Could not save your photo.')
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      {hasPhoto ? (
        <img
          src={`/api/tutors/${encodeURIComponent(tutorId)}/photo`}
          alt={`${name} profile`}
          className="size-20 rounded-full object-cover"
        />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-full bg-muted text-xl font-semibold" aria-label="No profile photo">
          {name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
        </div>
      )}
      <form onSubmit={upload} className="min-w-60 flex-1 space-y-3">
        <label className="form-field" htmlFor="tutor-profile-photo">
          <span>{hasPhoto ? 'Replace profile photo' : 'Add a profile photo'}</span>
          <Input
            ref={inputRef}
            id="tutor-profile-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
          />
        </label>
        <p className="text-sm text-muted-foreground">JPEG, PNG or WebP · up to 4 MB</p>
        <Button type="submit" disabled={pending}>
          {pending
            ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
            : <ImageUp data-icon="inline-start" aria-hidden="true" />}
          Save photo
        </Button>
        {notice && <p role={error ? 'alert' : 'status'} className={error ? 'form-error' : 'form-feedback'}>{notice}</p>}
      </form>
    </div>
  )
}
