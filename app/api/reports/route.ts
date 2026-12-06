import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getRequestUser } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { profiles, userReports } from '@/lib/db/schema'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { readLimitedRequestBody } from '@/lib/upload-validation'

const maxRequestSize = 5.5 * 1024 * 1024
const maxEvidenceSize = 5 * 1024 * 1024
const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png'])
const categorySchema = z.enum(['misleading_profile', 'suspicious_certificate', 'harassment', 'spam', 'fee_dispute', 'inappropriate_content', 'fraud', 'other'])

function validSignature(bytes: Uint8Array, type: string) {
  if (type === 'application/pdf') return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  return type === 'image/png' && bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
}

export async function POST(request: Request) {
  const reporter = await getRequestUser(request)
  if (!reporter || !['learner', 'tutor'].includes(reporter.role)) return NextResponse.json({ error: 'Sign in to submit a report.' }, { status: 401 })

  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'multipart/form-data') {
    return NextResponse.json({ error: 'Submit a valid report form.' }, { status: 415 })
  }
  const contentLength = request.headers.get('content-length')
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return NextResponse.json({ error: 'Invalid request size.' }, { status: 400 })
    if (Number(contentLength) > maxRequestSize) return NextResponse.json({ error: 'The evidence file is too large.' }, { status: 413 })
  }
  const bodyResult = await readLimitedRequestBody(request, maxRequestSize)
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: 'The evidence file is too large or the request is invalid.' },
      { status: bodyResult.tooLarge ? 413 : 400 },
    )
  }
  const uploadRequest = new Request(request.url, {
    method: 'POST',
    headers: request.headers,
    body: bodyResult.bytes,
  })
  const formData = await uploadRequest.formData().catch(() => null)
  if (!formData) return NextResponse.json({ error: 'Complete the report form and try again.' }, { status: 400 })
  const parsed = z.object({
    reportedUserId: z.uuid(),
    category: categorySchema,
    description: z.string().trim().min(20).max(3000),
  }).safeParse({
    reportedUserId: formData.get('reportedUserId'),
    category: formData.get('category'),
    description: formData.get('description'),
  })
  if (!parsed.success || parsed.data.reportedUserId === reporter.id) return NextResponse.json({ error: 'Check the report details and try again.' }, { status: 400 })
  const [reportedUser] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, parsed.data.reportedUserId)).limit(1)
  if (!reportedUser) return NextResponse.json({ error: 'That account could not be found.' }, { status: 404 })

  const file = formData.get('evidence')
  let evidencePath: string | null = null
  let uploadedEvidencePath: string | undefined
  if (file instanceof File && file.size > 0) {
    if (!allowedTypes.has(file.type) || file.size > maxEvidenceSize) return NextResponse.json({ error: 'Evidence must be a PDF, JPG or PNG under 5 MB.' }, { status: 400 })
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!validSignature(bytes, file.type)) return NextResponse.json({ error: 'The file content does not match its file type.' }, { status: 400 })
    const name = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100) || 'evidence'
    evidencePath = `${reporter.id}/${crypto.randomUUID()}-${name}`
    const storage = createSupabaseAdminClient().storage.from('report-evidence')
    const { error } = await storage.upload(evidencePath, bytes, { contentType: file.type, upsert: false })
    if (error) {
      console.error('[reports] Evidence upload failed', { error: error.name })
      return NextResponse.json({ error: 'We could not securely save the evidence file.' }, { status: 500 })
    }
    uploadedEvidencePath = evidencePath
  }

  try {
    const [report] = await db.insert(userReports).values({
      id: crypto.randomUUID(),
      reporterId: reporter.id,
      reportedUserId: parsed.data.reportedUserId,
      category: parsed.data.category,
      description: parsed.data.description,
      evidencePath,
    }).returning({ id: userReports.id, status: userReports.status })
    return NextResponse.json(report, { status: 201 })
  } catch (error) {
    if (uploadedEvidencePath) {
      const { error: cleanupError } = await createSupabaseAdminClient()
        .storage.from('report-evidence').remove([uploadedEvidencePath])
      if (cleanupError) console.error('[reports] Evidence cleanup failed', { error: cleanupError.name })
    }
    console.error('[reports] Database insert failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'We could not save your report. Please try again.' }, { status: 500 })
  }
}
