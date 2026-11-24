import { count, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog } from '@/lib/db/schema'

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const params = new URL(request.url).searchParams
  const rawPage = Number(params.get('page') ?? '1')
  const rawLimit = Number(params.get('limit') ?? '50')
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const limit = Number.isInteger(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50
  const action = (params.get('action') ?? '').trim().slice(0, 100)
  const filter = action ? eq(adminAuditLog.action, action) : undefined
  const [entries, totals] = await Promise.all([
    db.select({
      id: adminAuditLog.id,
      actorId: adminAuditLog.actorId,
      action: adminAuditLog.action,
      targetType: adminAuditLog.targetType,
      targetId: adminAuditLog.targetId,
      details: adminAuditLog.details,
      createdAt: adminAuditLog.createdAt,
    }).from(adminAuditLog).where(filter).orderBy(desc(adminAuditLog.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ total: count() }).from(adminAuditLog).where(filter),
  ])
  return NextResponse.json({ entries, total: totals[0]?.total ?? 0, page, limit })
}
