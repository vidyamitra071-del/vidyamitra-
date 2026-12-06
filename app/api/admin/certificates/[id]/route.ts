
import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { adminAuditLog, tutorCertificates } from '@/lib/db/schema'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const reviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().min(5).max(500).optional(),
}).strict().refine(
  value => value.decision !== 'rejected' || Boolean(value.reason),
  { path: ['reason'] }
)

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requestHasRole(request, 'admin')

    if (!admin || !isDesignatedAdminEmail(admin.email)) {
      return NextResponse.json(
        { error: 'Admin access required.' },
        { status: 403 }
      )
    }

    if (!request.headers.get('content-type')?.includes('application/json')) {
      return NextResponse.json(
        { error: 'Content-Type must be application/json.' },
        { status: 415 }
      )
    }

    const { id } = await context.params

    if (!id || id.length > 128) {
      return NextResponse.json(
        { error: 'Invalid certificate ID.' },
        { status: 400 }
      )
    }

    const rawBody = await request.text()

    if (rawBody.length > 2048) {
      return NextResponse.json(
        { error: 'Request body too large.' },
        { status: 413 }
      )
    }

    let body: unknown

    try {
      body = JSON.parse(rawBody)
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON.' },
        { status: 400 }
      )
    }

    const parsed = reviewSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Choose a valid decision and provide a reason when rejecting.' },
        { status: 400 }
      )
    }

    const result = await db.transaction(async tx => {
      // Set explicit Admin authorization context for the database trigger.
      // These settings are transaction-local and cannot leak through the pool.
      await tx.execute(
        sql`SELECT set_config('vidyamitra.authorized_admin_id', ${admin.id}, true)`
      )

      await tx.execute(
        sql`SELECT set_config('vidyamitra.certificate_operation', 'review', true)`
      )

      const [updated] = await tx
        .update(tutorCertificates)
        .set({
          status: parsed.data.decision,
          rejectionReason:
            parsed.data.decision === 'rejected'
              ? parsed.data.reason
              : null,
          reviewedBy: admin.id,
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(tutorCertificates.id, id),
            eq(tutorCertificates.status, 'pending')
          )
        )
        .returning({
          id: tutorCertificates.id,
          tutorId: tutorCertificates.tutorId,
          status: tutorCertificates.status,
        })

      if (!updated) return null

      // Keep the audit record atomic with the certificate review.
      await tx.insert(adminAuditLog).values({
        id: crypto.randomUUID(),
        actorId: admin.id,
        action: `certificate_${parsed.data.decision}`,
        targetType: 'tutor_certificate',
        targetId: id,
        details: {
          reason: parsed.data.reason ?? null,
        },
      })

      return updated
    })

    if (!result) {
      return NextResponse.json(
        { error: 'This certificate is no longer pending review.' },
        { status: 409 }
      )
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Certificate review failed:', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })

    return NextResponse.json(
      { error: 'Unable to process certificate review.' },
      { status: 500 }
    )
  }
}
