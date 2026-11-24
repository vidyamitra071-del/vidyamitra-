
import { createHmac, randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { contactSubmissions } from '@/lib/db/schema'

const contactSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(20).max(3000),
})

const maxRequestBytes = 16 * 1024

async function readLimitedBody(
  request: Request,
): Promise<
  | { ok: true; body: string }
  | { ok: false; tooLarge: boolean }
> {
  if (!request.body) {
    return { ok: true, body: '' }
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      totalBytes += value.byteLength

      if (totalBytes > maxRequestBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, tooLarge: true }
      }

      chunks.push(value)
    }

    const bytes = new Uint8Array(totalBytes)
    let offset = 0

    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    return {
      ok: true,
      body: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    }
  } catch {
    return { ok: false, tooLarge: false }
  } finally {
    reader.releaseLock()
  }
}

export async function POST(request: Request) {
  const contentType = request.headers
    .get('content-type')
    ?.split(';', 1)[0]
    .trim()
    .toLowerCase()

  if (contentType !== 'application/json') {
    return NextResponse.json(
      { error: 'Check the details and try again.' },
      { status: 415 },
    )
  }

  const contentLength = request.headers.get('content-length')

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return NextResponse.json(
        { error: 'Check the details and try again.' },
        { status: 400 },
      )
    }

    if (Number(contentLength) > maxRequestBytes) {
      return NextResponse.json(
        { error: 'Check the details and try again.' },
        { status: 413 },
      )
    }
  }

  const bodyResult = await readLimitedBody(request)

  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: 'Check the details and try again.' },
      { status: bodyResult.tooLarge ? 413 : 400 },
    )
  }

  let body: unknown

  try {
    body = JSON.parse(bodyResult.body)
  } catch {
    body = null
  }

  const parsed = contactSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Check the details and try again.' },
      { status: 400 },
    )
  }

  const ip =
    process.env.NODE_ENV === 'production'
      ? request.headers.get('x-real-ip')?.trim()
      : 'development'

  if (!ip || isIP(ip) === 0) {
    return NextResponse.json(
      { error: 'Contact form is temporarily unavailable.' },
      { status: 503 },
    )
  }

  const secret = process.env.CONTACT_HASH_SECRET

  if (!secret) {
    return NextResponse.json(
      { error: 'Contact form is temporarily unavailable.' },
      { status: 503 },
    )
  }

  const ipHash = createHmac('sha256', secret)
    .update(ip)
    .digest('hex')

  const windowStart = new Date(Date.now() - 60 * 60 * 1000)

  const submission = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${ipHash}, 0))`,
    )

    const recent = await tx
      .select({ id: contactSubmissions.id })
      .from(contactSubmissions)
      .where(
        sql`${contactSubmissions.ipHash} = ${ipHash}
          AND ${contactSubmissions.createdAt} >= ${windowStart}`,
      )
      .limit(5)

    if (recent.length >= 5) {
      return null
    }

    const [inserted] = await tx
      .insert(contactSubmissions)
      .values({
        id: randomUUID(),
        ...parsed.data,
        ipHash,
      })
      .returning({ id: contactSubmissions.id })

    return inserted
  })

  if (!submission) {
    return NextResponse.json(
      { error: 'Please wait before sending another message.' },
      { status: 429 },
    )
  }

  return NextResponse.json(
    { ok: true, id: submission.id },
    { status: 201 },
  )
}
