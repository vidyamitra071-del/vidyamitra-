import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, userReports } from '@/lib/db/schema'

const schema = z.object({
  status: z.enum(['under_review', 'resolved', 'rejected']),
  adminNotes: z.string().trim().max(2000).optional(),
})

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  const { id } = await context.params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check the report update.' }, { status: 400 })
  const [updated] = await db.update(userReports)
    .set({ status: parsed.data.status, adminNotes: parsed.data.adminNotes ?? null, updatedAt: new Date() })
    .where(and(eq(userReports.id, id), eq(userReports.status, 'pending')))
    .returning({ id: userReports.id, status: userReports.status })
  if (!updated) return NextResponse.json({ error: 'This report is no longer pending.' }, { status: 409 })
  await db.insert(adminAuditLog).values({ id: crypto.randomUUID(), actorId: admin.id, action: `report_${parsed.data.status}`, targetType: 'user_report', targetId: id, details: { adminNotes: parsed.data.adminNotes ?? null } })
  return NextResponse.json(updated)
}
