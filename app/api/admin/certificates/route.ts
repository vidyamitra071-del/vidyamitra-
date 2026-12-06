import { and, count, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { profiles, tutorCertificates } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const pageInput = Number(new URL(request.url).searchParams.get('page') ?? '1')
  const page = Number.isSafeInteger(pageInput) && pageInput > 0 ? pageInput : 1
  const pageSize = 20
  const conditions = [eq(tutorCertificates.status, 'pending')]
  const [certificates, totals] = await Promise.all([
    db.select({
      id: tutorCertificates.id,
      tutorId: tutorCertificates.tutorId,
      tutorName: profiles.name,
      fileName: tutorCertificates.fileName,
      contentType: tutorCertificates.contentType,
      submittedAt: tutorCertificates.submittedAt,
    }).from(tutorCertificates)
      .innerJoin(profiles, eq(profiles.id, tutorCertificates.tutorId))
      .where(and(...conditions))
      .orderBy(desc(tutorCertificates.submittedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(tutorCertificates).where(and(...conditions)),
  ])
  return NextResponse.json({ certificates, total: totals[0]?.total ?? 0, page, pageSize }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
