import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorProfiles } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { fileMatchesMimeSignature, readLimitedRequestBody } from '@/lib/upload-validation'

const maxFileSize = 4 * 1024 * 1024
const maxRequestSize = 4.5 * 1024 * 1024
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const fileExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export async function POST(request: Request) {
  const tutor = await requestHasRole(request, 'tutor')
  if (!tutor) {
    return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })
  }

  if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
    return NextResponse.json({ error: 'Submit a valid profile photo.' }, { status: 415 })
  }

  const contentLength = request.headers.get('content-length')
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return NextResponse.json({ error: 'Invalid request size.' }, { status: 400 })
    }
    if (Number(contentLength) > maxRequestSize) {
      return NextResponse.json({ error: 'The profile photo is too large.' }, { status: 413 })
    }
  }

  const bodyResult = await readLimitedRequestBody(request, maxRequestSize)
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: 'The profile photo is too large or the request is invalid.' },
      { status: bodyResult.tooLarge ? 413 : 400 },
    )
  }

  const uploadRequest = new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: bodyResult.bytes,
  })
  const formData = await uploadRequest.formData().catch(() => null)
  const file = formData?.get('file')

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Choose a JPEG, PNG or WebP profile photo.' }, { status: 400 })
  }
  if (!allowedTypes.has(file.type) || file.size < 1 || file.size > maxFileSize) {
    return NextResponse.json({ error: 'Profile photos must be JPEG, PNG or WebP and no larger than 4 MB.' }, { status: 400 })
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!fileMatchesMimeSignature(bytes, file.type)) {
    return NextResponse.json({ error: 'The file content does not match its image type.' }, { status: 400 })
  }

  const pathname = `${tutor.id}/${randomUUID()}.${fileExtensions[file.type]}`
  const storage = createSupabaseAdminClient().storage.from('tutor-photos')
  const { error: uploadError } = await storage.upload(pathname, bytes, {
    contentType: file.type,
    upsert: false,
  })
  if (uploadError) {
    console.error('[tutor-photo] Storage upload failed', { error: uploadError.name })
    return NextResponse.json({ error: 'We could not securely save that photo.' }, { status: 500 })
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ path: tutorProfiles.profilePhotoPath })
        .from(tutorProfiles)
        .where(eq(tutorProfiles.userId, tutor.id))
        .for('update')
        .limit(1)

      await tx.insert(tutorProfiles).values({
        userId: tutor.id,
        profilePhotoPath: pathname,
        profilePhotoContentType: file.type,
      }).onConflictDoUpdate({
        target: tutorProfiles.userId,
        set: {
          profilePhotoPath: pathname,
          profilePhotoContentType: file.type,
          updatedAt: new Date(),
        },
      })

      return existing?.path ?? null
    })

    if (result && result.startsWith(`${tutor.id}/`)) {
      const { error: cleanupError } = await storage.remove([result])
      if (cleanupError) {
        console.error('[tutor-photo] Previous photo cleanup failed', { error: cleanupError.name })
      }
    }

    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    const { error: cleanupError } = await storage.remove([pathname])
    if (cleanupError) {
      console.error('[tutor-photo] Failed-upload cleanup failed', { error: cleanupError.name })
    }
    console.error('[tutor-photo] Database update failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'We could not save the profile photo.' }, { status: 500 })
  }
}
