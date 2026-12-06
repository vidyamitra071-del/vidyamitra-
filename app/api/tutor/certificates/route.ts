
import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { hashTutorEmail } from '@/lib/auth/tutor-email-otp'
import { db } from '@/lib/db'
import { tutorCertificates, tutorEmailVerifications, tutorProfiles } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { fileMatchesMimeSignature, readLimitedRequestBody } from '@/lib/upload-validation'

const maxFileSize = 4 * 1024 * 1024
const maxRequestSize = 4.5 * 1024 * 1024

const allowedTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
])

export async function POST(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Sign in with a tutor account to continue.' },
      { status: 401 },
    )
  }

  const [verification] = await db.select({
    emailHash: tutorEmailVerifications.emailHash,
    challengeVerifiedAt: tutorEmailVerifications.verifiedAt,
  }).from(tutorProfiles)
    .leftJoin(tutorEmailVerifications, eq(tutorEmailVerifications.userId, tutorProfiles.userId))
    .where(eq(tutorProfiles.userId, currentUser.id)).limit(1)
  if (!verification?.challengeVerifiedAt
    || verification.emailHash !== hashTutorEmail(currentUser.authEmail)) {
    return NextResponse.json({ error: 'Verify your registered email before uploading a qualification certificate.' }, { status: 409 })
  }

  const contentType = request.headers
    .get('content-type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase()

  if (contentType !== 'multipart/form-data') {
    return NextResponse.json(
      { error: 'Submit a valid certificate upload form.' },
      { status: 415 },
    )
  }

  const contentLength = request.headers.get('content-length')

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return NextResponse.json(
        { error: 'Invalid request size.' },
        { status: 400 },
      )
    }

    if (Number(contentLength) > maxRequestSize) {
      return NextResponse.json(
        { error: 'The uploaded file is too large.' },
        { status: 413 },
      )
    }
  }

  const bodyResult = await readLimitedRequestBody(request, maxRequestSize)

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: 'The uploaded file is too large or the request is invalid.' },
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
    return NextResponse.json(
      { error: 'Choose a PDF, JPG or PNG certificate.' },
      { status: 400 },
    )
  }

  if (
    !allowedTypes.has(file.type) ||
    file.size < 1 ||
    file.size > maxFileSize
  ) {
    return NextResponse.json(
      { error: 'Files must be PDF, JPG or PNG and no larger than 4 MB.' },
      { status: 400 },
    )
  }

  const bytes = new Uint8Array(await file.arrayBuffer())

  if (!fileMatchesMimeSignature(bytes, file.type)) {
    return NextResponse.json(
      { error: 'The file content does not match its file type.' },
      { status: 400 },
    )
  }

  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) ||
    'certificate'

  const pathname = `${currentUser.id}/${randomUUID()}-${safeName}`
  const storage = createSupabaseAdminClient().storage.from('certificates')

  const { error: uploadError } = await storage.upload(pathname, bytes, {
    contentType: file.type,
    upsert: false,
  })

  if (uploadError) {
    console.error('[certificates] Storage upload failed', {
      error: uploadError.name,
    })

    return NextResponse.json(
      { error: 'We could not securely save that file. Please try again.' },
      { status: 500 },
    )
  }

  try {
    const record = await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT set_config(
          'vidyamitra.actor_id',
          ${currentUser.id},
          true
        )
      `)

      const [inserted] = await tx
        .insert(tutorCertificates)
        .values({
          id: randomUUID(),
          tutorId: currentUser.id,
          pathname,
          fileName: safeName,
          contentType: file.type,
          sizeBytes: file.size,
        })
        .returning({
          id: tutorCertificates.id,
          status: tutorCertificates.status,
        })

      return inserted
    })

    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    const { error: cleanupError } = await storage.remove([pathname])

    if (cleanupError) {
      console.error('[certificates] Uploaded file cleanup failed', {
        error: cleanupError.name,
      })
    }

    console.error('[certificates] Database insert failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })

    return NextResponse.json(
      { error: 'We could not securely save that file. Please try again.' },
      { status: 500 },
    )
  }
}
