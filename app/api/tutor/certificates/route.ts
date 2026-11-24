
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorCertificates } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

const maxFileSize = 4 * 1024 * 1024
const maxRequestSize = 4.5 * 1024 * 1024

const allowedTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
])

function isExpectedFileType(bytes: Uint8Array, type: string) {
  if (type === 'application/pdf') {
    return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
  }

  if (type === 'image/jpeg') {
    return (
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    )
  }

  if (type === 'image/png') {
    return bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
  }

  return false
}

async function readLimitedBody(request: Request) {
  if (!request.body) {
    return { ok: false as const, tooLarge: false }
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      totalBytes += value.byteLength

      if (totalBytes > maxRequestSize) {
        await reader.cancel().catch(() => {})
        return { ok: false as const, tooLarge: true }
      }

      chunks.push(value)
    }

    const bytes = new Uint8Array(totalBytes)
    let offset = 0

    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    return { ok: true as const, bytes }
  } catch {
    return { ok: false as const, tooLarge: false }
  } finally {
    reader.releaseLock()
  }
}

export async function POST(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Sign in with a tutor account to continue.' },
      { status: 401 },
    )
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

  const bodyResult = await readLimitedBody(request)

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

  if (!isExpectedFileType(bytes, file.type)) {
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
