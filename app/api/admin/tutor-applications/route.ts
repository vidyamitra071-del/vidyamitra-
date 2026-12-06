import { and, count, desc, eq, inArray } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isDesignatedAdminEmail } from '@/lib/admin-auth'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { profiles, tutorCertificates, tutorProfiles, tutorSkills } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

const verificationStatuses = [
  'draft',
  'pending',
  'approved',
  'rejected',
  'resubmission_required',
] as const

function applicationConditions(status: string) {
  const conditions = [eq(profiles.role, 'tutor')]
  if (status !== 'all') {
    conditions.push(eq(tutorProfiles.verificationStatus, status as typeof verificationStatuses[number]))
  }
  return and(...conditions)
}

export async function GET(request: Request) {
  const admin = await requestHasRole(request, 'admin')
  if (!admin || !isDesignatedAdminEmail(admin.authEmail)) {
    return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })
  }

  const params = new URL(request.url).searchParams
  const status = params.get('status') ?? 'all'
  if (status !== 'all' && !verificationStatuses.includes(status as typeof verificationStatuses[number])) {
    return NextResponse.json({ error: 'Choose a valid verification status.' }, { status: 400 })
  }

  const pageInput = Number(params.get('page') ?? '1')
  const page = Number.isSafeInteger(pageInput) && pageInput > 0 ? pageInput : 1
  const pageSize = 50
  const counts = await Promise.all([
    db.select({ total: count() }).from(tutorProfiles).innerJoin(profiles, eq(profiles.id, tutorProfiles.userId)).where(eq(profiles.role, 'tutor')),
    ...verificationStatuses.map((verificationStatus) =>
      db.select({ total: count() }).from(tutorProfiles).innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
        .where(and(eq(profiles.role, 'tutor'), eq(tutorProfiles.verificationStatus, verificationStatus))),
    ),
    db.select({ total: count() }).from(tutorProfiles).innerJoin(profiles, eq(profiles.id, tutorProfiles.userId)).where(applicationConditions(status)),
  ])
  const totalApplications = counts[0]?.[0]?.total ?? 0
  const statusCounts = Object.fromEntries(
    verificationStatuses.map((verificationStatus, index) => [
      verificationStatus,
      counts[index + 1]?.[0]?.total ?? 0,
    ]),
  )
  const filteredTotal = counts[verificationStatuses.length + 1]?.[0]?.total ?? 0

  const applications = await db.select({
    tutorId: tutorProfiles.userId,
    name: profiles.name,
    email: profiles.email,
    registeredAt: profiles.createdAt,
    verificationStatus: tutorProfiles.verificationStatus,
  }).from(tutorProfiles)
    .innerJoin(profiles, eq(profiles.id, tutorProfiles.userId))
    .where(applicationConditions(status))
    .orderBy(desc(profiles.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  const tutorIds = applications.map((application) => application.tutorId)
  const [skills, certificates] = tutorIds.length
    ? await Promise.all([
      db.select({ tutorId: tutorSkills.tutorId, name: tutorSkills.name, category: tutorSkills.category })
        .from(tutorSkills).where(inArray(tutorSkills.tutorId, tutorIds)),
      db.select({ tutorId: tutorCertificates.tutorId, status: tutorCertificates.status })
        .from(tutorCertificates).where(inArray(tutorCertificates.tutorId, tutorIds)),
    ])
    : [[], []]

  const skillsByTutor = new Map<string, { name: string; category: string }[]>()
  for (const skill of skills) {
    skillsByTutor.set(skill.tutorId, [...(skillsByTutor.get(skill.tutorId) ?? []), skill])
  }
  const certificateStatusesByTutor = new Map<string, Set<string>>()
  for (const certificate of certificates) {
    const statuses = certificateStatusesByTutor.get(certificate.tutorId) ?? new Set<string>()
    statuses.add(certificate.status)
    certificateStatusesByTutor.set(certificate.tutorId, statuses)
  }

  return NextResponse.json({
    counts: { total: totalApplications, ...statusCounts },
    total: filteredTotal,
    page,
    pageSize,
    applications: applications.map((application) => {
      const certificateStatuses = certificateStatusesByTutor.get(application.tutorId)
      return {
        ...application,
        skills: skillsByTutor.get(application.tutorId) ?? [],
        certificateStatus: !certificateStatuses?.size
          ? 'missing'
          : certificateStatuses.size === 1
            ? [...certificateStatuses][0]
            : 'mixed',
      }
    }),
  }, { headers: { 'Cache-Control': 'no-store' } })
}
