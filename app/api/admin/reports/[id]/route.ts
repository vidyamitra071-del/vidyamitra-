import { and, eq, inArray } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, userReports } from '@/lib/db/schema'

const schema = z.object({
  status: z.enum(['under_review', 'resolved', 'rejected']),
  adminNotes: z.string().trim().max(2000).optional(),
}).strict().refine(
  (value) => value.status === 'under_review' || (value.adminNotes?.length ?? 0) >= 5,
  { path: ['adminNotes'], message: 'A reason of at least five characters is required to resolve or dismiss a report.' },
)

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Invalid report ID.' }, { status: 400 })
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check the report update and provide a reason of at least five characters when resolving or dismissing it.' }, { status: 400 })

  const updated = await db.transaction(async (tx) => {
    const [report] = await tx.select({ status: userReports.status })
      .from(userReports)
      .where(eq(userReports.id, id))
      .for('update')
      .limit(1)
    if (!report) return { kind: 'missing' as const }
    if (!['pending', 'under_review'].includes(report.status)) return { kind: 'closed' as const }

    const [result] = await tx.update(userReports)
      .set({
        status: parsed.data.status,
        adminNotes: parsed.data.adminNotes || null,
        updatedAt: new Date(),
      })
      .where(and(
        eq(userReports.id, id),
        inArray(userReports.status, ['pending', 'under_review']),
      ))
      .returning({ id: userReports.id, status: userReports.status })
    if (!result) return { kind: 'closed' as const }

    await tx.insert(adminAuditLog).values({
      id: crypto.randomUUID(),
      actorId: admin.id,
      action: `report_${parsed.data.status}`,
      targetType: 'user_report',
      targetId: id,
      details: { adminNotes: parsed.data.adminNotes ?? null, previousStatus: report.status },
    })
    return { kind: 'updated' as const, report: result }
  })

  if (updated.kind === 'missing') return NextResponse.json({ error: 'Report not found.' }, { status: 404 })
  if (updated.kind === 'closed') return NextResponse.json({ error: 'This report is already closed.' }, { status: 409 })
  return NextResponse.json(updated.report)
}
