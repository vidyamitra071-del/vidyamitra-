import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, contactSettings } from '@/lib/db/schema'

const settingsSchema = z.object({
  contactEmail: z.union([z.email(), z.literal('')]).optional(),
  phone: z.string().max(40).optional(),
  whatsapp: z.string().max(40).optional(),
  address: z.string().max(300).optional(),
  emailEnabled: z.boolean(),
  phoneEnabled: z.boolean(),
  whatsappEnabled: z.boolean(),
  addressEnabled: z.boolean(),
})

export async function PUT(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check the contact details.' }, { status: 400 })
  await db.transaction(async (tx) => {
    await tx.insert(contactSettings)
      .values({ singleton: true, ...parsed.data, updatedAt: new Date() })
      .onConflictDoUpdate({ target: contactSettings.singleton, set: { ...parsed.data, updatedAt: new Date() } })
    await tx.insert(adminAuditLog).values({
      id: crypto.randomUUID(),
      actorId: admin.id,
      action: 'contact_settings_updated',
      targetType: 'contact_settings',
      details: { fields: Object.keys(parsed.data) },
    })
  })
  return NextResponse.json({ ok: true })
}
