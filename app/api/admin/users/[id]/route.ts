import { and, eq, inArray } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, profiles } from '@/lib/db/schema'

const statusReason = z.string().trim().min(5).max(500)
const updateSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('active'), reason: z.string().trim().max(500).optional() }).strict(),
  z.object({ status: z.literal('suspended'), reason: statusReason }).strict(),
  z.object({ status: z.literal('deactivated'), reason: statusReason }).strict(),
])

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: 'Invalid account ID.' }, { status: 400 })
  const parsed = updateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid status and provide a reason when restricting an account.' }, { status: 400 })
  if (id === admin.id) return NextResponse.json({ error: 'You cannot change your own account status.' }, { status: 409 })

  const result = await db.transaction(async (tx) => {
    const [target] = await tx.select({ id: profiles.id, role: profiles.role, accountStatus: profiles.accountStatus })
      .from(profiles).where(eq(profiles.id, id)).limit(1)
    if (!target) return { kind: 'missing' as const }
    if (target.role === 'admin') return { kind: 'admin' as const }
    if (target.accountStatus === parsed.data.status) return { kind: 'unchanged' as const }

    const [updated] = await tx.update(profiles).set({
      accountStatus: parsed.data.status,
      accountStatusReason: parsed.data.status === 'active' ? null : parsed.data.reason,
      updatedAt: new Date(),
    }).where(and(
      eq(profiles.id, id),
      inArray(profiles.role, ['learner', 'tutor']),
      eq(profiles.accountStatus, target.accountStatus),
    )).returning({
      id: profiles.id,
      role: profiles.role,
      accountStatus: profiles.accountStatus,
      accountStatusReason: profiles.accountStatusReason,
    })
    if (!updated) return { kind: 'changed' as const }

    await tx.insert(adminAuditLog).values({
      id: crypto.randomUUID(),
      actorId: admin.id,
      action: `account_${parsed.data.status}`,
      targetType: 'profile',
      targetId: id,
      details: { reason: parsed.data.reason ?? null },
    })
    return { kind: 'updated' as const, account: updated }
  })

  if (result.kind === 'missing') return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  if (result.kind === 'admin') return NextResponse.json({ error: 'The administrator account cannot be changed here.' }, { status: 409 })
  if (result.kind === 'unchanged') return NextResponse.json({ error: 'The account already has that status.' }, { status: 409 })
  if (result.kind === 'changed') return NextResponse.json({ error: 'This account changed. Refresh and try again.' }, { status: 409 })
  return NextResponse.json(result.account)
}
