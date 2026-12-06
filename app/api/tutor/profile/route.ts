
import { and, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { requestHasRole } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { tutorProfiles, tutorSkills } from '@/lib/db/schema'

const skillSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum([
    'academic',
    'programming',
    'languages',
    'communication',
    'music',
    'sports',
    'arts',
    'other',
  ]),
})

const phoneSchema = z.string()
  .regex(/^\+[1-9]\d{7,14}$/, 'Use international format, for example +919876543210.')
  .or(z.literal(''))
  .default('')

const profileSchema = z.object({
  headline: z.string().trim().min(8).max(120),
  bio: z.string().trim().min(40).max(2000),
  city: z.string().trim().min(2).max(80),
  qualifications: z.string().trim().max(2000).default(''),
  yearsExperience: z.number().int().min(0).max(60),
  hourlyFee: z.number().min(0).max(100000),
  demoFee: z.number().min(0).max(25000),
  contactPhone: phoneSchema,
  contactWhatsapp: phoneSchema,
  shareContact: z.boolean().default(false),
  profilePublished: z.boolean().default(false),
  teachingMode: z.enum(['online', 'offline', 'both']).optional(),
  preferredTeachingLocation: z.string().trim().max(160).optional(),
  languagesKnown: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  teachingDescription: z.string().trim().min(40).max(2000).optional(),
  skills: z.array(skillSchema).min(1).max(20),
})

export async function PUT(request: Request) {
  const currentUser = await requestHasRole(request, 'tutor')

  if (!currentUser) {
    return NextResponse.json(
      { error: 'Sign in with a tutor account to continue.' },
      { status: 401 },
    )
  }

  const parsed = profileSchema.safeParse(
    await request.json().catch(() => null),
  )

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Check your profile details and try again.' },
      { status: 400 },
    )
  }

  if (
    parsed.data.shareContact &&
    !parsed.data.contactPhone &&
    !parsed.data.contactWhatsapp
  ) {
    return NextResponse.json(
      { error: 'Add a phone number or WhatsApp number before enabling contact sharing.' },
      { status: 400 },
    )
  }

  const { skills, ...profile } = parsed.data

  const persistedProfile = {
    ...profile,
    contactPhone: profile.contactPhone || null,
    contactWhatsapp: profile.contactWhatsapp || null,
    hourlyFee: String(profile.hourlyFee),
    demoFee: String(profile.demoFee),
  }

  const result = await db.transaction(async (tx) => {
    const [existingProfile] = await tx
      .select({
        verificationStatus: tutorProfiles.verificationStatus,
        profilePublished: tutorProfiles.profilePublished,
        qualifications: tutorProfiles.qualifications,
      })
      .from(tutorProfiles)
      .where(eq(tutorProfiles.userId, currentUser.id))
      .for('update')
      .limit(1)
    const existingSkills = await tx
      .select({ name: tutorSkills.name, category: tutorSkills.category })
      .from(tutorSkills)
      .where(eq(tutorSkills.tutorId, currentUser.id))
    const verificationStatus = existingProfile?.verificationStatus ?? 'pending'
    const skillsKey = (items: typeof skills) => items
      .map((skill) => `${skill.category}\u0000${skill.name.toLocaleLowerCase()}`)
      .sort()
      .join('\u0001')
    const materialProfileChange = verificationStatus === 'approved' && (
      skillsKey(existingSkills) !== skillsKey(skills) ||
      (existingProfile?.qualifications ?? '') !== profile.qualifications
    )
    const resubmitting =
      verificationStatus === 'rejected' ||
      verificationStatus === 'resubmission_required' ||
      materialProfileChange
    const profilePublished = resubmitting ? false : profile.profilePublished

    if (profile.profilePublished && verificationStatus !== 'approved' && !resubmitting) {
      return { kind: 'awaiting_approval' as const }
    }

    // Establish the verified API actor for database triggers.
    // This setting is local to this transaction.
    await tx.execute(
      sql`SELECT set_config('vidyamitra.actor_id', ${currentUser.id}, true)`,
    )
    if (materialProfileChange) {
      await tx.execute(
        sql`SELECT set_config('vidyamitra.verification_change', 'material_profile_change', true)`,
      )
    }

    const updatedAt = new Date()
    if (existingProfile?.profilePublished) {
      await tx.update(tutorProfiles)
        .set({ profilePublished: false, updatedAt })
        .where(eq(tutorProfiles.userId, currentUser.id))
    }

    await tx
      .delete(tutorSkills)
      .where(eq(tutorSkills.tutorId, currentUser.id))

    await tx.insert(tutorSkills).values(
      skills.map((skill) => ({
        id: crypto.randomUUID(),
        tutorId: currentUser.id,
        ...skill,
      })),
    )

    await tx
      .insert(tutorProfiles)
      .values({
        userId: currentUser.id,
        ...persistedProfile,
        profilePublished,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: tutorProfiles.userId,
        set: {
          ...persistedProfile,
          profilePublished,
          ...(resubmitting
            ? {
                verificationStatus: 'pending' as const,
                verificationReason: null,
                verificationReviewedBy: null,
                verificationReviewedAt: null,
              }
            : {}),
          updatedAt,
        },
      })

    return { kind: 'saved' as const, resubmitted: resubmitting }
  })

  if (result.kind === 'awaiting_approval') {
    return NextResponse.json(
      { error: 'Your tutor application must be approved before you can publish this profile.' },
      { status: 409 },
    )
  }

  if (result.resubmitted) {
    return NextResponse.json({ ok: true, verificationStatus: 'pending', resubmitted: true })
  }

  return NextResponse.json({ ok: true })
}
