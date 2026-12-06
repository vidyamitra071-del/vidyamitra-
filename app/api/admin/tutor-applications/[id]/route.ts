import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import {
  adminAuditLog,
  profiles,
  tutorAvailability,
  tutorCertificates,
  tutorProfiles,
  tutorSkills,
} from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

const verificationActions = [
  'tutor_verification_approved',
  'tutor_verification_rejected',
  'tutor_verification_resubmission_required',
] as const

function auditReason(details: unknown) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null
  const reason = Reflect.get(details, 'reason')
  return typeof reason === 'string' ? reason : null
}

const reason = z.string().trim().min(5).max(500)
const decisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approved') }).strict(),
  z.object({ decision: z.literal('rejected'), reason }).strict(),
  z.object({ decision: z.literal('resubmission_required'), reason }).strict(),
])

type RouteContext = { params: Promise<{ id: string }> }

async function getPlatformAdmin(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  return admin && isDesignatedAdminEmail(admin.authEmail) ? admin : null
}

export async function GET(request: Request, context: RouteContext) {
  const admin = await getPlatformAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid tutor ID.' }, { status: 400 })
  }

  const [application] = await db.select({
    tutorId: tutorProfiles.userId,
    name: profiles.name,
    email: profiles.email,
    registeredAt: profiles.createdAt,
    accountStatus: profiles.accountStatus,
    headline: tutorProfiles.headline,
    bio: tutorProfiles.bio,
    city: tutorProfiles.city,
    qualifications: tutorProfiles.qualifications,
    profilePhotoPath: tutorProfiles.profilePhotoPath,
    yearsExperience: tutorProfiles.yearsExperience,
    hourlyFee: tutorProfiles.hourlyFee,
    demoFee: tutorProfiles.demoFee,
    profilePublished: tutorProfiles.profilePublished,
    verificationStatus: tutorProfiles.verificationStatus,
    verificationReason: tutorProfiles.verificationReason,
    verificationReviewedBy: tutorProfiles.verificationReviewedBy,
    verificationReviewedAt: tutorProfiles.verificationReviewedAt,
  }).from(tutorProfiles)
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(and(eq(tutorProfiles.userId, id), eq(profiles.role, 'tutor')))
    .limit(1)

  if (!application) return NextResponse.json({ error: 'Tutor application not found.' }, { status: 404 })

  const [skills, availability, certificates] = await Promise.all([
    db.select({ name: tutorSkills.name, category: tutorSkills.category })
      .from(tutorSkills).where(eq(tutorSkills.tutorId, id)),
    db.select({
      weekday: tutorAvailability.weekday,
      startTime: tutorAvailability.startTime,
      endTime: tutorAvailability.endTime,
    }).from(tutorAvailability).where(eq(tutorAvailability.tutorId, id))
      .orderBy(tutorAvailability.weekday, tutorAvailability.startTime),
    db.select({
      id: tutorCertificates.id,
      fileName: tutorCertificates.fileName,
      contentType: tutorCertificates.contentType,
      sizeBytes: tutorCertificates.sizeBytes,
      status: tutorCertificates.status,
      rejectionReason: tutorCertificates.rejectionReason,
      submittedAt: tutorCertificates.submittedAt,
    }).from(tutorCertificates).where(eq(tutorCertificates.tutorId, id))
      .orderBy(tutorCertificates.submittedAt),
  ])

  const decisions = await db.select({
    id: adminAuditLog.id,
    actorId: adminAuditLog.actorId,
    action: adminAuditLog.action,
    details: adminAuditLog.details,
    createdAt: adminAuditLog.createdAt,
  }).from(adminAuditLog)
    .where(and(
      eq(adminAuditLog.targetType, 'tutor_application'),
      eq(adminAuditLog.targetId, id),
      inArray(adminAuditLog.action, [...verificationActions]),
    ))
    .orderBy(desc(adminAuditLog.createdAt))

  const { profilePhotoPath, ...applicationDetails } = application
  return NextResponse.json({
    ...applicationDetails,
    skills,
    availability,
    certificates,
    profilePhoto: profilePhotoPath
      ? `/api/tutors/${encodeURIComponent(id)}/photo`
      : null,
    decisionHistory: decisions.map((decision) => ({
      id: decision.id,
      reviewerId: decision.actorId,
      decision: decision.action === 'tutor_verification_approved'
        ? 'approved'
        : decision.action === 'tutor_verification_rejected'
          ? 'rejected'
          : 'resubmission_required',
      reason: auditReason(decision.details),
      reviewedAt: decision.createdAt,
    })),
  }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(request: Request, context: RouteContext) {
  const admin = await getPlatformAdmin(request)
  if (!admin) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 })
  }

  const { id } = await context.params
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid tutor ID.' }, { status: 400 })
  }

  const rawBody = await request.text()
  if (rawBody.length > 2048) return NextResponse.json({ error: 'Request body too large.' }, { status: 413 })
  let body: unknown
  try {
    body = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 })
  }
  const parsed = decisionSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Choose a valid decision and provide a reason of at least five characters when rejecting or requesting corrections.',
    }, { status: 400 })
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [application] = await tx.select({
        tutorId: tutorProfiles.userId,
        role: profiles.role,
        verificationStatus: tutorProfiles.verificationStatus,
      }).from(tutorProfiles)
        .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
        .where(and(eq(tutorProfiles.userId, id), eq(profiles.role, 'tutor')))
        .for('update')
        .limit(1)
      if (!application) return { kind: 'missing' as const }

      await tx.execute(sql`
        SELECT set_config(
          'vidyamitra.authorized_admin_id',
          ${admin.id},
          true
        )
      `)

      const reviewedAt = new Date()
      const rejectionReason = parsed.data.decision === 'approved'
        ? null
        : parsed.data.reason
      const [updated] = await tx.update(tutorProfiles).set({
        verificationStatus: parsed.data.decision,
        verificationReason: rejectionReason,
        verificationReviewedBy: admin.id,
        verificationReviewedAt: reviewedAt,
        ...(parsed.data.decision === 'approved' ? {} : { profilePublished: false }),
        updatedAt: reviewedAt,
      }).where(eq(tutorProfiles.userId, application.tutorId))
        .returning({ verificationStatus: tutorProfiles.verificationStatus })

      if (!updated) return { kind: 'changed' as const }

      await tx.insert(adminAuditLog).values({
        id: crypto.randomUUID(),
        actorId: admin.id,
        action: `tutor_verification_${parsed.data.decision}`,
        targetType: 'tutor_application',
        targetId: application.tutorId,
        details: {
          decision: parsed.data.decision,
          reason: rejectionReason,
          previousStatus: application.verificationStatus,
        },
        createdAt: reviewedAt,
      })

      return {
        kind: 'updated' as const,
        verificationStatus: updated.verificationStatus,
      }
    })

    if (result.kind === 'missing') {
      return NextResponse.json({ error: 'Tutor application not found.' }, { status: 404 })
    }
    if (result.kind === 'changed') {
      return NextResponse.json({ error: 'This tutor application changed. Refresh and try again.' }, { status: 409 })
    }
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[admin:tutor-verification] Decision failed', {
      error: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'Unable to save the tutor verification decision.' }, { status: 500 })
  }
}
