import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorCertificates } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

const maxFileSize = 5 * 1024 * 1024
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png'])

function isExpectedFileType(bytes: Uint8Array, type: string) {
  if (type === 'application/pdf') return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (type === 'image/png') return bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
  return false
}

export async function POST(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')
  if (!currentUser) return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })
  const formData = await request.formData().catch(() => null)
  const file = formData?.get('file')
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a PDF, JPG or PNG certificate.' }, { status: 400 })
  if (!allowedTypes.has(file.type) || file.size < 1 || file.size > maxFileSize) {
    return NextResponse.json({ error: 'Files must be PDF, JPG or PNG and no larger than 5 MB.' }, { status: 400 })
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isExpectedFileType(bytes, file.type)) return NextResponse.json({ error: 'The file content does not match its file type.' }, { status: 400 })

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'certificate'
  const pathname = `${currentUser.id}/${crypto.randomUUID()}-${safeName}`
  const storage = createSupabaseAdminClient().storage.from('certificates')
  const { error: uploadError } = await storage.upload(pathname, bytes, {
    contentType: file.type,
    upsert: false,
  })
  if (uploadError) {
    console.error('[certificates] Storage upload failed', { error: uploadError.name })
    return NextResponse.json({ error: 'We could not securely save that file. Please try again.' }, { status: 500 })
  }

  try {
    const [record] = await db.insert(tutorCertificates).values({
      id: crypto.randomUUID(),
      tutorId: currentUser.id,
      pathname,
      fileName: safeName,
      contentType: file.type,
      sizeBytes: file.size,
    }).returning({ id: tutorCertificates.id, status: tutorCertificates.status })
    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    const { error: cleanupError } = await storage.remove([pathname])
    if (cleanupError) {
      console.error('[certificates] Uploaded file cleanup failed', { error: cleanupError.name })
    }
    console.error('[certificates] Database insert failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'We could not securely save that file. Please try again.' }, { status: 500 })
  }
}
