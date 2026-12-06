import { NextResponse } from 'next/server'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { hashTutorEmail } from '@/lib/auth/tutor-email-otp'
import { db } from '@/lib/db'
import { profiles, tutorCertificates, tutorEmailVerifications, tutorProfiles, tutorSkills } from '@/lib/db/schema'

const skillSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum(['academic', 'programming', 'languages', 'communication', 'music', 'sports', 'arts', 'other']),
})

const submitSchema = z.object({
  name: z.string().trim().min(2).max(80),
  mobilePhone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
  headline: z.string().trim().min(8).max(120),
  bio: z.string().trim().min(40).max(2000),
  city: z.string().trim().min(2).max(80),
  qualifications: z.string().trim().min(2).max(2000),
  yearsExperience: z.number().int().min(0).max(60),
  hourlyFee: z.number().min(0).max(100000),
  demoFee: z.number().min(0).max(25000),
  teachingMode: z.enum(['online', 'offline', 'both']),
  preferredTeachingLocation: z.string().trim().min(2).max(160),
  languagesKnown: z.array(z.string().trim().min(1).max(80)).min(1).max(30),
  teachingDescription: z.string().trim().min(40).max(2000),
  skills: z.array(skillSchema).min(1).max(20),
  profilePublished: z.boolean().default(false),
}).strict()

export async function POST(request: Request) {
  const tutor = await requestHasRole(request, 'tutor')
  if (!tutor) return NextResponse.json({ error: 'Sign in with a tutor account to continue.' }, { status: 401 })

  const parsed = submitSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Complete all required profile and teaching information before submission.' }, { status: 400 })
  }

  const emailHash = hashTutorEmail(tutor.authEmail)

  try {
    const result = await db.transaction(async (tx) => {
      const [profile] = await tx.select({
        verificationStatus: tutorProfiles.verificationStatus,
      }).from(tutorProfiles).where(eq(tutorProfiles.userId, tutor.id)).for('update').limit(1)
      if (!profile) return { kind: 'missing' as const }
      const [emailVerification] = await tx.select({ emailHash: tutorEmailVerifications.emailHash, verifiedAt: tutorEmailVerifications.verifiedAt })
        .from(tutorEmailVerifications).where(eq(tutorEmailVerifications.userId, tutor.id)).for('update').limit(1)
      if (!emailVerification?.verifiedAt || emailVerification.emailHash !== emailHash) return { kind: 'email' as const }
      if (!['draft', 'rejected', 'resubmission_required'].includes(profile.verificationStatus)) {
        return { kind: 'locked' as const }
      }

      const [certificate] = await tx.select({ id: tutorCertificates.id })
        .from(tutorCertificates)
        .where(and(
          eq(tutorCertificates.tutorId, tutor.id),
          inArray(tutorCertificates.status, ['pending', 'approved']),
        ))
        .limit(1)
      if (!certificate) return { kind: 'certificate' as const }

      await tx.execute(sql`SELECT set_config('vidyamitra.actor_id', ${tutor.id}, true)`)

      const submittedAt = new Date()
      await tx.update(profiles)
        .set({ name: parsed.data.name, updatedAt: submittedAt })
        .where(eq(profiles.id, tutor.id))

      await tx.delete(tutorSkills).where(eq(tutorSkills.tutorId, tutor.id))
      await tx.insert(tutorSkills).values(parsed.data.skills.map((skill) => ({
        id: crypto.randomUUID(),
        tutorId: tutor.id,
        ...skill,
      })))

      await tx.update(tutorProfiles).set({
        headline: parsed.data.headline,
        bio: parsed.data.bio,
        city: parsed.data.city,
        qualifications: parsed.data.qualifications,
        yearsExperience: parsed.data.yearsExperience,
        hourlyFee: String(parsed.data.hourlyFee),
        demoFee: String(parsed.data.demoFee),
        teachingMode: parsed.data.teachingMode,
        preferredTeachingLocation: parsed.data.preferredTeachingLocation,
        languagesKnown: parsed.data.languagesKnown,
        teachingDescription: parsed.data.teachingDescription,
        mobilePhone: parsed.data.mobilePhone,
        profilePublished: false,
        verificationStatus: 'pending',
        verificationReason: null,
        verificationReviewedBy: null,
        verificationReviewedAt: null,
        applicationSubmittedAt: submittedAt,
        updatedAt: submittedAt,
      }).where(eq(tutorProfiles.userId, tutor.id))

      return { kind: 'submitted' as const }
    })

    if (result.kind === 'missing') return NextResponse.json({ error: 'Tutor profile not found.' }, { status: 404 })
    if (result.kind === 'email') return NextResponse.json({ error: 'Verify your registered email before submitting.' }, { status: 409 })
    if (result.kind === 'locked') return NextResponse.json({ error: 'Your application cannot be resubmitted in its current state.' }, { status: 409 })
    if (result.kind === 'certificate') return NextResponse.json({ error: 'Upload a qualification certificate before submitting.' }, { status: 409 })
    return NextResponse.json({ ok: true, verificationStatus: 'pending' })
  } catch (error) {
    console.error('[tutor-application] Submission failed', { error: error instanceof Error ? error.name : 'UnknownError' })
    return NextResponse.json({ error: 'We could not submit your tutor application.' }, { status: 500 })
  }
}
