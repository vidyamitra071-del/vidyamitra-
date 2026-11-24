import { createHmac } from 'node:crypto'
import { and, eq, gte } from 'drizzle-orm'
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

export async function POST(request: Request) {
  const parsed = contactSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check the details and try again.' }, { status: 400 })

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const secret = process.env.CONTACT_HASH_SECRET
  if (!secret) return NextResponse.json({ error: 'Contact form is temporarily unavailable.' }, { status: 503 })
  const ipHash = createHmac('sha256', secret).update(ip).digest('hex')
  const recent = await db.select({ id: contactSubmissions.id }).from(contactSubmissions)
    .where(and(eq(contactSubmissions.ipHash, ipHash), gte(contactSubmissions.createdAt, new Date(Date.now() - 60 * 60 * 1000))))
    .limit(5)
  if (recent.length >= 5) return NextResponse.json({ error: 'Please wait before sending another message.' }, { status: 429 })

  const [submission] = await db.insert(contactSubmissions).values({
    id: crypto.randomUUID(),
    ...parsed.data,
    ipHash,
  }).returning({ id: contactSubmissions.id })
  return NextResponse.json({ ok: true, id: submission.id }, { status: 201 })
}
